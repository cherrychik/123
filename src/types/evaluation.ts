import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'teacher' | 'reviewer';

export type EvaluationStatus = 'draft' | 'submitted' | 'revision_requested' | 'reviewed';

export const ADMIN_BOOTSTRAP_EMAIL = 'gskimm2naver@gmail.com';

export const FIELD_LIMITS = {
  uidMax: 128,
  displayNameMax: 60,
  departmentMax: 40,
  categoryTitleMax: 80,
  categoryDescMax: 300,
  itemTitleMax: 120,
  itemCriteriaMax: 400,
  scoreOptionsMax: 10,
  maxScoreLimit: 1000,
  orderMax: 100,
  teacherNameMax: 60,
  evidenceMax: 500,
  responsesMax: 60,
  signaturePathMax: 8000,
  signatureNameMax: 60,
  reviewerCommentMax: 500,
  emailMax: 128,
  dateRegex: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  idRegex: /^[a-zA-Z0-9_\-]+$/,
  emailRegex: /^[a-zA-Z0-9_.@\-]+$/,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RoleInvite {
  email: string;
  role: UserRole;
  invitedBy: string;
  createdAt?: Timestamp | null;
}

export interface RubricCategory {
  id: string;
  title: string;
  description: string;
  order: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RubricItem {
  id: string;
  categoryId: string;
  title: string;
  criteria: string;
  scoreOptions: number[];
  maxScore: number;
  order: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ItemResponse {
  score: number;
  evidence: string;
}

export interface TeacherEvaluation {
  id: string;
  ownerUid: string;
  teacherName: string;
  evaluationDate: string;
  responses: Record<string, ItemResponse>;
  totalScore: number;
  maxPossibleScore: number;
  signatureSvgPath: string;
  signatureName: string;
  status: EvaluationStatus;
  reviewerComment: string;
  reviewerRank: number;
  reviewedBy: string;
  isDemo: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '관리자',
  teacher: '교사(사용자)',
  reviewer: '검토자',
};

export const STATUS_LABELS: Record<EvaluationStatus, string> = {
  draft: '작성 중',
  submitted: '제출 완료',
  revision_requested: '보완 요청(반려)',
  reviewed: '검토 완료',
};
