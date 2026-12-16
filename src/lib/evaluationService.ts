import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  FIELD_LIMITS,
  type EvaluationStatus,
  type ItemResponse,
  type RoleInvite,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
  type UserProfile,
  type UserRole,
} from '../types/evaluation';

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, FIELD_LIMITS.uidMax);
  if (cleaned.length > 0 && FIELD_LIMITS.idRegex.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`, prefix);
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeEvaluationTotals(
  items: RubricItem[],
  responses: Record<string, ItemResponse>
): { totalScore: number; maxPossibleScore: number } {
  let totalScore = 0;
  let maxPossibleScore = 0;
  for (const item of items) {
    maxPossibleScore += Number(item.maxScore) || 0;
    const resp = responses[item.id];
    if (resp && typeof resp.score === 'number' && Number.isFinite(resp.score) && resp.score >= 0) {
      totalScore += resp.score;
    }
  }
  return {
    totalScore: Math.min(10000, Math.max(0, Math.round(totalScore * 100) / 100)),
    maxPossibleScore: Math.min(10000, Math.max(0, Math.round(maxPossibleScore * 100) / 100)),
  };
}

export async function ensureUserProfile(user: User): Promise<{
  profile: UserProfile;
  adminSetupClaimed: boolean;
}> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const isBootstrap =
      user.emailVerified && user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

    let adminSetupClaimed = true;
    try {
      const setupSnap = await getDoc(doc(db, 'systemConfig', 'adminSetup'));
      adminSetupClaimed = setupSnap.exists();
    } catch {
      adminSetupClaimed = true;
    }

    const normalizedEmail =
      user.emailVerified && user.email ? user.email.trim().toLowerCase() : '';
    let invitedRole: UserRole | null = null;
    if (normalizedEmail && FIELD_LIMITS.emailRegex.test(normalizedEmail)) {
      try {
        const inviteSnap = await getDoc(doc(db, 'roleInvites', normalizedEmail));
        if (inviteSnap.exists()) {
          invitedRole = (inviteSnap.data() as RoleInvite).role;
        }
      } catch {
        invitedRole = null;
      }
    }

    if (isBootstrap && !adminSetupClaimed) {
      try {
        await setDoc(doc(db, 'systemConfig', 'adminSetup'), {
          primaryAdminUid: sanitizeId(user.uid, 'admin'),
          claimedAt: serverTimestamp(),
        });
        adminSetupClaimed = true;
      } catch {
        // Already claimed concurrently
      }
    }

    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      let resolvedRole = data.role;
      if (isBootstrap && data.role !== 'admin') {
        resolvedRole = 'admin';
      } else if (!isBootstrap && invitedRole && data.role !== invitedRole) {
        await updateDoc(ref, {
          role: invitedRole,
          updatedAt: serverTimestamp(),
        });
        resolvedRole = invitedRole;
      }
      return {
        profile: {
          uid: data.uid,
          displayName: data.displayName,
          role: resolvedRole,
          department: data.department ?? '',
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        },
        adminSetupClaimed,
      };
    }

    const defaultName =
      clampStr(
        user.displayName || user.email?.split('@')[0] || '교원',
        FIELD_LIMITS.displayNameMax
      ) || '교원';
    const initialRole: UserRole = isBootstrap ? 'admin' : (invitedRole ?? 'teacher');

    await setDoc(ref, {
      uid: sanitizeId(user.uid, 'user'),
      displayName: defaultName,
      role: initialRole,
      department: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      profile: {
        uid: user.uid,
        displayName: defaultName,
        role: initialRole,
        department: '',
      },
      adminSetupClaimed,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function claimFirstRunAdmin(uid: string): Promise<void> {
  const path = 'systemConfig/adminSetup';
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'systemConfig', 'adminSetup'), {
      primaryAdminUid: sanitizeId(uid, 'admin'),
      claimedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      role: 'admin',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchRoleInvites(): Promise<RoleInvite[]> {
  const path = 'roleInvites';
  try {
    const q = query(collection(db, 'roleInvites'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RoleInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoleInvite(
  rawEmail: string,
  role: UserRole,
  adminUid: string
): Promise<void> {
  const email = rawEmail.trim().toLowerCase().slice(0, FIELD_LIMITS.emailMax);
  if (!email || !email.includes('@') || !FIELD_LIMITS.emailRegex.test(email)) {
    throw new Error('올바른 Google 이메일 주소를 입력해 주세요.');
  }
  const path = `roleInvites/${email}`;
  try {
    await setDoc(doc(db, 'roleInvites', email), {
      email,
      role,
      invitedBy: sanitizeId(adminUid, 'admin'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRoleInvite(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const path = `roleInvites/${normalized}`;
  try {
    await deleteDoc(doc(db, 'roleInvites', normalized));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateOwnProfileInfo(
  uid: string,
  displayName: string,
  department: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(displayName, FIELD_LIMITS.displayNameMax) || '교원',
      department: clampStr(department, FIELD_LIMITS.departmentMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRole(targetUid: string, role: UserRole): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchRubricData(): Promise<{
  categories: RubricCategory[];
  items: RubricItem[];
}> {
  try {
    const catSnap = await getDocs(
      query(
        collection(db, 'rubricCategories'),
        where('order', '>=', 0),
        orderBy('order', 'asc'),
        limit(50)
      )
    );
    const categories = catSnap.docs.map((d) => d.data() as RubricCategory);

    const itemSnap = await getDocs(
      query(
        collection(db, 'rubricItems'),
        where('order', '>=', 0),
        orderBy('order', 'asc'),
        limit(100)
      )
    );
    const items = itemSnap.docs.map((d) => d.data() as RubricItem);

    return { categories, items };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'rubricCategories/rubricItems');
  }
}

export async function saveCategory(
  input: { id?: string; title: string; description: string; order: number },
  actorUid: string
): Promise<string> {
  const id = input.id ? sanitizeId(input.id, 'cat') : generateId('cat');
  const path = `rubricCategories/${id}`;
  const title = clampStr(input.title, FIELD_LIMITS.categoryTitleMax);
  if (!title) {
    throw new Error('항목 제목을 입력해 주세요.');
  }
  const description = clampStr(input.description, FIELD_LIMITS.categoryDescMax);
  const order = Math.max(0, Math.min(FIELD_LIMITS.orderMax, Math.floor(input.order)));

  try {
    if (input.id) {
      await updateDoc(doc(db, 'rubricCategories', id), {
        title,
        description,
        order,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'rubricCategories', id), {
        id,
        title,
        description,
        order,
        createdBy: sanitizeId(actorUid, 'admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategoryWithItems(
  categoryId: string,
  childItemIds: string[]
): Promise<void> {
  const path = `rubricCategories/${categoryId}`;
  try {
    const batch = writeBatch(db);
    for (const itemId of childItemIds) {
      batch.delete(doc(db, 'rubricItems', itemId));
    }
    batch.delete(doc(db, 'rubricCategories', categoryId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveRubricItem(
  input: {
    id?: string;
    categoryId: string;
    title: string;
    criteria: string;
    scoreOptions: number[];
    order: number;
  },
  actorUid: string
): Promise<string> {
  const id = input.id ? sanitizeId(input.id, 'item') : generateId('item');
  const path = `rubricItems/${id}`;
  const title = clampStr(input.title, FIELD_LIMITS.itemTitleMax);
  if (!title) {
    throw new Error('문항 제목을 입력해 주세요.');
  }
  const cleanOptions = Array.from(
    new Set(
      input.scoreOptions
        .filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= FIELD_LIMITS.maxScoreLimit)
        .map((n) => Math.round(n * 10) / 10)
    )
  )
    .sort((a, b) => b - a)
    .slice(0, FIELD_LIMITS.scoreOptionsMax);

  if (cleanOptions.length === 0) {
    throw new Error('유효한 선택 배점을 1개 이상 입력해 주세요.');
  }
  const maxScore = Math.max(...cleanOptions);
  if (maxScore <= 0) {
    throw new Error('최대 배점은 0보다 커야 합니다.');
  }

  const criteria = clampStr(input.criteria, FIELD_LIMITS.itemCriteriaMax);
  const order = Math.max(0, Math.min(FIELD_LIMITS.orderMax, Math.floor(input.order)));

  try {
    if (input.id) {
      await updateDoc(doc(db, 'rubricItems', id), {
        categoryId: sanitizeId(input.categoryId, 'cat'),
        title,
        criteria,
        scoreOptions: cleanOptions,
        maxScore,
        order,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'rubricItems', id), {
        id,
        categoryId: sanitizeId(input.categoryId, 'cat'),
        title,
        criteria,
        scoreOptions: cleanOptions,
        maxScore,
        order,
        createdBy: sanitizeId(actorUid, 'admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteRubricItem(itemId: string): Promise<void> {
  const path = `rubricItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'rubricItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMyEvaluations(uid: string): Promise<TeacherEvaluation[]> {
  const path = 'evaluations';
  try {
    const q = query(
      collection(db, 'evaluations'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<TeacherEvaluation, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllEvaluations(): Promise<TeacherEvaluation[]> {
  const path = 'evaluations';
  try {
    const q = query(collection(db, 'evaluations'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<TeacherEvaluation, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherEvaluation(params: {
  existingId?: string;
  ownerUid: string;
  teacherName: string;
  evaluationDate: string;
  responses: Record<string, ItemResponse>;
  items: RubricItem[];
  signatureSvgPath: string;
  signatureName: string;
  targetStatus: 'draft' | 'submitted';
}): Promise<string> {
  const id = params.existingId ? sanitizeId(params.existingId, 'eval') : generateId('eval');
  const path = `evaluations/${id}`;

  const teacherName = clampStr(params.teacherName, FIELD_LIMITS.teacherNameMax);
  if (!teacherName) {
    throw new Error('작성자 성명을 입력해 주세요.');
  }
  const evaluationDate = FIELD_LIMITS.dateRegex.test(params.evaluationDate)
    ? params.evaluationDate
    : todayIsoDate();

  const sanitizedResponses: Record<string, ItemResponse> = {};
  const entries = Object.entries(params.responses).slice(0, FIELD_LIMITS.responsesMax);
  for (const [itemId, val] of entries) {
    if (!FIELD_LIMITS.idRegex.test(itemId)) continue;
    sanitizedResponses[itemId] = {
      score:
        typeof val.score === 'number' && Number.isFinite(val.score) && val.score >= 0
          ? val.score
          : -1,
      evidence: clampStr(val.evidence || '', FIELD_LIMITS.evidenceMax),
    };
  }

  const { totalScore, maxPossibleScore } = computeEvaluationTotals(params.items, sanitizedResponses);
  const signatureSvgPath = params.signatureSvgPath.slice(0, FIELD_LIMITS.signaturePathMax);
  const signatureName = clampStr(params.signatureName, FIELD_LIMITS.signatureNameMax);

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'evaluations', id), {
        teacherName,
        evaluationDate,
        responses: sanitizedResponses,
        totalScore,
        maxPossibleScore,
        signatureSvgPath,
        signatureName,
        status: params.targetStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'evaluations', id), {
        ownerUid: sanitizeId(params.ownerUid, 'user'),
        teacherName,
        evaluationDate,
        responses: sanitizedResponses,
        totalScore,
        maxPossibleScore,
        signatureSvgPath,
        signatureName,
        status: params.targetStatus,
        reviewerComment: '',
        reviewerRank: 0,
        reviewedBy: '',
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, params.existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function recallEvaluationToDraft(evaluationId: string): Promise<void> {
  const path = `evaluations/${evaluationId}`;
  try {
    await updateDoc(doc(db, 'evaluations', evaluationId), {
      status: 'draft',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitReviewAndRank(params: {
  evaluationId: string;
  status: Extract<EvaluationStatus, 'submitted' | 'reviewed' | 'revision_requested'>;
  reviewerComment: string;
  reviewerRank: number;
  reviewerUid: string;
}): Promise<void> {
  const path = `evaluations/${params.evaluationId}`;
  try {
    await updateDoc(doc(db, 'evaluations', params.evaluationId), {
      status: params.status,
      reviewerComment: clampStr(params.reviewerComment, FIELD_LIMITS.reviewerCommentMax),
      reviewerRank: Math.max(0, Math.min(10000, Math.floor(params.reviewerRank))),
      reviewedBy: sanitizeId(params.reviewerUid, 'reviewer'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchSaveRanks(
  updates: Array<{ evaluationId: string; reviewerRank: number; status: EvaluationStatus; reviewerComment: string }>,
  reviewerUid: string
): Promise<void> {
  const path = 'evaluations';
  try {
    const batch = writeBatch(db);
    for (const u of updates.slice(0, 100)) {
      batch.update(doc(db, 'evaluations', u.evaluationId), {
        reviewerRank: Math.max(0, Math.min(10000, Math.floor(u.reviewerRank))),
        status: u.status,
        reviewerComment: clampStr(u.reviewerComment, FIELD_LIMITS.reviewerCommentMax),
        reviewedBy: sanitizeId(reviewerUid, 'reviewer'),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEvaluation(evaluationId: string): Promise<void> {
  const path = `evaluations/${evaluationId}`;
  try {
    await deleteDoc(doc(db, 'evaluations', evaluationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleRubricAndDemoData(adminUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    const categories = [
      {
        id: 'cat_demo_instruction',
        title: '1. 수업 및 생활지도 실적',
        description: '수업 공개, 수업 개선 연구 및 학생 생활지도 참여 실적을 정량 평가합니다.',
        order: 1,
      },
      {
        id: 'cat_demo_duty',
        title: '2. 담임 및 학교 업무분장',
        description: '학급 담임, 보직 및 기피 업무 수행 실적을 정량 평가합니다.',
        order: 2,
      },
      {
        id: 'cat_demo_training',
        title: '3. 직무연수 및 전문성 신장',
        description: '연간 직무연수 이수 시간 및 교육 연구 활동 실적을 평가합니다.',
        order: 3,
      },
    ];

    for (const cat of categories) {
      batch.set(doc(db, 'rubricCategories', cat.id), {
        ...cat,
        createdBy: sanitizeId(adminUid, 'admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const items = [
      {
        id: 'item_demo_1',
        categoryId: 'cat_demo_instruction',
        title: '수업 공개 및 동료 장학 참여 횟수',
        criteria: '3회 이상 공개·참관(20점) / 2회(15점) / 1회(10점) / 미참여(0점)',
        scoreOptions: [20, 15, 10, 0],
        maxScore: 20,
        order: 1,
      },
      {
        id: 'item_demo_2',
        categoryId: 'cat_demo_instruction',
        title: '교과 수업 시수 및 방과후·보충 지도',
        criteria: '주당 20시수 이상(20점) / 16~19시수(15점) / 15시수 이하(10점)',
        scoreOptions: [20, 15, 10],
        maxScore: 20,
        order: 2,
      },
      {
        id: 'item_demo_3',
        categoryId: 'cat_demo_duty',
        title: '학급 담임 및 부장교사 수행 여부',
        criteria: '담임 겸 보직(25점) / 학급 담임 또는 보직교사(20점) / 비담임(10점)',
        scoreOptions: [25, 20, 10],
        maxScore: 25,
        order: 3,
      },
      {
        id: 'item_demo_4',
        categoryId: 'cat_demo_duty',
        title: '학교 공통 행정 및 위원회 간사 수행',
        criteria: '핵심 업무 2건 이상(15점) / 1건(10점) / 일반 지원(5점)',
        scoreOptions: [15, 10, 5],
        maxScore: 15,
        order: 4,
      },
      {
        id: 'item_demo_5',
        categoryId: 'cat_demo_training',
        title: '연간 직무연수 이수 실적',
        criteria: '60시간 이상(10점) / 30~59시간(7점) / 15~29시간(4점) / 미만(1점)',
        scoreOptions: [10, 7, 4, 1],
        maxScore: 10,
        order: 5,
      },
      {
        id: 'item_demo_6',
        categoryId: 'cat_demo_training',
        title: '교내 전문적 학습공동체 운영 및 참여',
        criteria: '운영 책임자(10점) / 정기 참여(7점) / 간헐 참여(3점)',
        scoreOptions: [10, 7, 3],
        maxScore: 10,
        order: 6,
      },
    ];

    for (const item of items) {
      batch.set(doc(db, 'rubricItems', item.id), {
        ...item,
        createdBy: sanitizeId(adminUid, 'admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const demoDate = todayIsoDate();
    const demoTeachers = [
      {
        id: 'eval_demo_kim',
        teacherName: '김가상 (모형 교원 A)',
        scores: [20, 20, 25, 15, 10, 7],
        evidences: [
          '공개수업 3회 실시(교내 수업나눔 주간 공문 #2026-14)',
          '주당 21시수 담당(1학기·2학기 시간표 기준)',
          '3학년 2반 담임 및 교육연구부장 겸임',
          '학교교육과정위원회 간사 및 학업성적관리위원',
          '직무연수 68시간 이수(나이스 연수이수 대장 확인)',
          '에듀테크 수업연구회 정기 모임 12회 참여',
        ],
        status: 'submitted' as EvaluationStatus,
        sigPath: 'M 24 58 L 46 34 L 58 62 L 88 38 L 114 54',
      },
      {
        id: 'eval_demo_lee',
        teacherName: '이예시 (모형 교원 B)',
        scores: [15, 20, 20, 10, 10, 10],
        evidences: [
          '동료장학 공개수업 2회 완료(5월·10월)',
          '주당 20시수 수업 및 기초학력 보충지도',
          '2학년 4반 학급 담임 수행',
          '생활안전부 학교폭력 예방 업무 담당',
          '원격·집합 직무연수 총 62시간 이수',
          '기초학력 학습공동체 팀장 운영',
        ],
        status: 'submitted' as EvaluationStatus,
        sigPath: 'M 28 52 L 54 44 L 78 60 L 106 36 L 130 50',
      },
      {
        id: 'eval_demo_park',
        teacherName: '박모형 (모형 교원 C)',
        scores: [15, 15, 20, 10, 7, 7],
        evidences: [
          '공개수업 2회(교과협의회 참관록 첨부)',
          '주당 18시수 담당',
          '1학년 1반 학급 담임',
          '환경·봉사활동 담당(업무분장표 #12)',
          '직무연수 45시간 이수',
          '융합수업 연구공동체 정규 회원',
        ],
        status: 'submitted' as EvaluationStatus,
        sigPath: 'M 30 42 L 60 62 L 92 40 L 122 58',
      },
    ];

    for (const demo of demoTeachers) {
      const responses: Record<string, ItemResponse> = {};
      let totalScore = 0;
      items.forEach((item, idx) => {
        const s = demo.scores[idx];
        totalScore += s;
        responses[item.id] = { score: s, evidence: demo.evidences[idx] };
      });
      batch.set(doc(db, 'evaluations', demo.id), {
        ownerUid: sanitizeId(adminUid, 'admin'),
        teacherName: demo.teacherName,
        evaluationDate: demoDate,
        responses,
        totalScore,
        maxPossibleScore: 100,
        signatureSvgPath: demo.sigPath,
        signatureName: demo.teacherName.split(' ')[0],
        status: demo.status,
        reviewerComment: '',
        reviewerRank: 0,
        reviewedBy: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rubricCategories/rubricItems/evaluations');
  }
}

export async function clearDemoEvaluations(evals: TeacherEvaluation[]): Promise<number> {
  const demoList = evals.filter((e) => e.isDemo);
  if (demoList.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const d of demoList) {
      batch.delete(doc(db, 'evaluations', d.id));
    }
    await batch.commit();
    return demoList.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'evaluations');
  }
}

async function deleteCollectionDocs(
  collectionPath: string,
  buildQuery: () => ReturnType<typeof query>,
  shouldDelete: (id: string) => boolean = () => true
): Promise<number> {
  let deletedCount = 0;
  try {
    while (true) {
      const snap = await getDocs(buildQuery());
      const targets = snap.docs.filter((d) => shouldDelete(d.id));
      if (targets.length === 0) {
        break;
      }
      for (let i = 0; i < targets.length; i += 400) {
        const chunk = targets.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const d of chunk) {
          batch.delete(d.ref);
        }
        await batch.commit();
        deletedCount += chunk.length;
      }
      if (snap.docs.length < 400) {
        break;
      }
    }
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, collectionPath);
  }
}

export async function clearAllEvaluations(): Promise<number> {
  return deleteCollectionDocs('evaluations', () =>
    query(collection(db, 'evaluations'), limit(400))
  );
}

export async function resetEntireSchoolData(
  currentAdminUid: string,
  resetAdminClaim: boolean
): Promise<{
  evaluationsDeleted: number;
  itemsDeleted: number;
  categoriesDeleted: number;
  invitesDeleted: number;
  usersDeleted: number;
}> {
  const evaluationsDeleted = await deleteCollectionDocs('evaluations', () =>
    query(collection(db, 'evaluations'), limit(400))
  );

  const itemsDeleted = await deleteCollectionDocs('rubricItems', () =>
    query(collection(db, 'rubricItems'), where('order', '>=', 0), limit(400))
  );

  const categoriesDeleted = await deleteCollectionDocs('rubricCategories', () =>
    query(collection(db, 'rubricCategories'), where('order', '>=', 0), limit(400))
  );

  const invitesDeleted = await deleteCollectionDocs('roleInvites', () =>
    query(collection(db, 'roleInvites'), limit(400))
  );

  const usersDeleted = await deleteCollectionDocs(
    'users',
    () => query(collection(db, 'users'), limit(400)),
    (uid) => uid !== currentAdminUid
  );

  if (resetAdminClaim) {
    try {
      const setupRef = doc(db, 'systemConfig', 'adminSetup');
      const setupSnap = await getDoc(setupRef);
      if (setupSnap.exists()) {
        await deleteDoc(setupRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'systemConfig/adminSetup');
    }

    try {
      await deleteDoc(doc(db, 'users', currentAdminUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${currentAdminUid}`);
    }
  }

  return {
    evaluationsDeleted,
    itemsDeleted,
    categoriesDeleted,
    invitesDeleted,
    usersDeleted: resetAdminClaim ? usersDeleted + 1 : usersDeleted,
  };
}
