import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { CheckSquare, ClipboardList, FileCheck2, Info, LogIn, LogOut, Shield } from 'lucide-react';
import { AdminRubricManager } from './components/AdminRubricManager';
import { AssumptionsModal } from './components/AssumptionsModal';
import { ReviewerRankingBoard } from './components/ReviewerRankingBoard';
import { TeacherEvaluationForm } from './components/TeacherEvaluationForm';
import {
  claimFirstRunAdmin,
  ensureUserProfile,
  fetchAllEvaluations,
  fetchAllUsers,
  fetchMyEvaluations,
  fetchRoleInvites,
  fetchRubricData,
} from './lib/evaluationService';
import { auth, firebaseConfigured, googleProvider, testConnection } from './lib/firebase';
import {
  ROLE_LABELS,
  type RoleInvite,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
  type UserProfile,
} from './types/evaluation';

type ActiveTab = 'teacher' | 'reviewer' | 'admin';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('teacher');

  const [categories, setCategories] = useState<RubricCategory[]>([]);
  const [items, setItems] = useState<RubricItem[]>([]);
  const [myEvaluations, setMyEvaluations] = useState<TeacherEvaluation[]>([]);
  const [allEvaluations, setAllEvaluations] = useState<TeacherEvaluation[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [roleInvites, setRoleInvites] = useState<RoleInvite[]>([]);
  const [adminSetupClaimed, setAdminSetupClaimed] = useState(true);
  const [claimingAdmin, setClaimingAdmin] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);

  useEffect(() => {
    if (!firebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setCategories([]);
        setItems([]);
        setMyEvaluations([]);
        setAllEvaluations([]);
        setAllUsers([]);
        setRoleInvites([]);
        setAdminSetupClaimed(true);
      }
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (user: User, rethrow = false) => {
    setLoadingData(true);
    setAppError(null);
    try {
      const { profile: userProfile, adminSetupClaimed: claimed } = await ensureUserProfile(user);
      setProfile(userProfile);
      setAdminSetupClaimed(claimed);

      const rubric = await fetchRubricData();
      setCategories(rubric.categories);
      setItems(rubric.items);

      const mine = await fetchMyEvaluations(user.uid);
      setMyEvaluations(mine);

      if (userProfile.role === 'admin' || userProfile.role === 'reviewer') {
        const [evals, users, invites] = await Promise.all([
          fetchAllEvaluations(),
          fetchAllUsers(),
          userProfile.role === 'admin' ? fetchRoleInvites() : Promise.resolve([]),
        ]);
        setAllEvaluations(evals);
        setAllUsers(users);
        setRoleInvites(invites);
      } else {
        setAllEvaluations([]);
        setAllUsers([]);
        setRoleInvites([]);
      }
    } catch (err) {
      let msg = err instanceof Error ? err.message : '데이터를 불러오지 못했습니다.';
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = `권한 또는 연결 오류: ${parsed.error}`;
      } catch {
        // plain error message
      }
      setAppError(msg);
      if (rethrow) {
        throw new Error(msg);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    void loadWorkspaceData(firebaseUser);
  }, [authReady, firebaseUser, loadWorkspaceData]);

  // Adjust active tab if user role changes or lacks access
  useEffect(() => {
    if (!profile) return;
    if (profile.role === 'teacher' && activeTab !== 'teacher') {
      setActiveTab('teacher');
    } else if (profile.role === 'reviewer' && activeTab === 'admin') {
      setActiveTab('reviewer');
    }
  }, [profile, activeTab]);

  const handleLogin = async () => {
    if (!firebaseConfigured || !auth) {
      setAppError('Firebase 연결 환경변수가 설정되지 않았습니다.');
      return;
    }
    setAppError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAppError(
        err instanceof Error ? `로그인 실패: ${err.message}` : 'Google 로그인에 실패했습니다.'
      );
    }
  };

  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
    }
    setActiveTab('teacher');
  };

  const refreshAll = async () => {
    if (firebaseUser) {
      await loadWorkspaceData(firebaseUser, true);
    }
  };

  const canAccessReviewer = profile?.role === 'reviewer' || profile?.role === 'admin';
  const canAccessAdmin = profile?.role === 'admin';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('teacher')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
          >
            교원 정량평가 입력기
          </button>

          <nav aria-label="주 메뉴" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {profile && (
              <button
                type="button"
                onClick={() => setActiveTab('teacher')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'teacher'
                    ? 'border-blue-800 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                평가 입력
              </button>
            )}
            {profile && canAccessReviewer && (
              <button
                type="button"
                onClick={() => setActiveTab('reviewer')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'reviewer'
                    ? 'border-blue-800 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                검토·순위
              </button>
            )}
            {profile && canAccessAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'admin'
                    ? 'border-blue-800 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                관리자 설정
              </button>
            )}
            <button
              type="button"
              onClick={() => setAssumptionsOpen(true)}
              className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              운용 기준·제약
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {!authReady ? (
              <span className="text-xs text-slate-500 whitespace-nowrap">확인 중...</span>
            ) : firebaseUser ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                로그아웃
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLogin}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Google 로그인
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {appError && (
          <div
            role="alert"
            className="mb-6 bg-rose-50 border border-rose-200 text-rose-900 rounded-lg px-4 py-3 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <span>{appError}</span>
            {firebaseUser && (
              <button
                type="button"
                onClick={refreshAll}
                className="text-xs font-medium underline shrink-0 self-start sm:self-auto"
              >
                다시 불러오기
              </button>
            )}
          </div>
        )}

        {!firebaseConfigured ? (
          <section className="bg-white border border-amber-200 rounded-lg p-8 space-y-5 max-w-3xl mx-auto">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-amber-800">초기 연결 안내</p>
              <h1 className="text-xl font-bold text-slate-900">
                Firebase 데이터베이스 연결 설정이 필요합니다
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                외부 호스팅(Vercel 등)에서 처음 배포된 상태이거나 연결 설정이 비어 있습니다. 호스팅 서비스의 환경변수(Environment Variables)에 아래 Firebase 값을 입력하고 다시 배포(Redeploy)해 주세요.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs font-mono-num text-slate-800 space-y-1">
              <div>VITE_FIREBASE_API_KEY</div>
              <div>VITE_FIREBASE_AUTH_DOMAIN</div>
              <div>VITE_FIREBASE_PROJECT_ID</div>
              <div>VITE_FIREBASE_APP_ID</div>
              <div>VITE_FIREBASE_STORAGE_BUCKET</div>
              <div>VITE_FIREBASE_MESSAGING_SENDER_ID</div>
              <div>VITE_FIREBASE_DATABASE_ID (기본 Firestore는 (default))</div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              자세한 설정 순서는 저장소의 README.md 안내를 참고하시고, 배포 완료 후 Firebase 콘솔 &gt; Authentication &gt; 승인된 도메인에 현재 웹사이트 주소를 추가해 주세요.
            </p>
          </section>
        ) : !authReady ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
            <div className="h-6 w-48 bg-slate-200 rounded" />
            <div className="h-4 w-96 max-w-full bg-slate-100 rounded" />
            <div className="h-32 w-full bg-slate-100 rounded" />
          </div>
        ) : !firebaseUser ? (
          /* Signed-out Landing Workspace */
          <div className="space-y-8">
            <section className="bg-white border border-slate-200 rounded-lg p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-blue-800">
                    성과급 등급 산정 행정업무 지원 · 종이 없는 정량평가 입력기
                  </p>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
                    종이 수합과 수기 계산 없이 정확하게 마치는 교원 정량평가
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                    관리자가 평가 항목·문항·배점을 설정하면, 교사는 온라인으로 배점을 선택하고 근거자료와 전자 서명을 입력합니다.
                    총점이 자동 합산되며, 검토자 화면에서 근거 확인과 순위 산정까지 한 번에 처리할 수 있습니다.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleLogin}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    Google 계정으로 시작하기
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssumptionsOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    <Info className="w-4 h-4" aria-hidden="true" />
                    설계 기준·운용 가정 확인
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
                <h2 className="text-sm font-semibold text-slate-900">역할별 화면 및 정보 보호 구조</h2>
                <div className="space-y-4 text-sm">
                  <div className="flex items-start gap-3">
                    <Shield className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-medium text-slate-900">01. 관리자</div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        평가 항목, 항목별 문항, 선택 배점 구성 및 사용자 역할(교사·검토자·관리자) 지정
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <CheckSquare className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-medium text-slate-900">02. 교사 (사용자)</div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        문항별 점수 선택, 근거자료 입력, 실시간 총점 확인, 날짜·전자서명 작성 및 제출
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <FileCheck2 className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-medium text-slate-900">03. 검토자</div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        제출된 근거자료와 서명 검증, 보완 요청(반려), 총점 기준 순위 산정 및 CSV 내보내기
                      </p>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-500 pt-3 border-t border-slate-200">
                  개인정보 보호 원칙: 일반 교사는 본인 입력 자료만 조회할 수 있으며, 타인의 평가 자료는 서버 보안 규칙에 의해 관리자·검토자만 열람할 수 있습니다.
                </p>
              </div>
            </section>
          </div>
        ) : (
          /* Signed-in Workspace */
          <div className="space-y-6">
            {/* Workspace Identity & Mobile Tab Bar */}
            <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-semibold text-slate-900">
                  {profile?.displayName ?? firebaseUser.displayName ?? '사용자'}
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-slate-700 font-medium">
                  권한: {profile ? ROLE_LABELS[profile.role] : '확인 중'}
                </span>
                {firebaseUser.email && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500">{firebaseUser.email}</span>
                  </>
                )}
              </div>

              {/* Mobile / Compact Role Switch Tabs */}
              <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
                <button
                  type="button"
                  onClick={() => setActiveTab('teacher')}
                  className={`px-3 py-1.5 text-xs font-medium rounded ${
                    activeTab === 'teacher' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  평가 입력
                </button>
                {canAccessReviewer && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('reviewer')}
                    className={`px-3 py-1.5 text-xs font-medium rounded ${
                      activeTab === 'reviewer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    검토·순위
                  </button>
                )}
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('admin')}
                    className={`px-3 py-1.5 text-xs font-medium rounded ${
                      activeTab === 'admin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    관리자 설정
                  </button>
                )}
              </div>
            </div>

            {!adminSetupClaimed && profile && profile.role !== 'admin' && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900">
                    초기 관리자 권한이 아직 등록되지 않았습니다
                  </h2>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    새로운 학교 데이터베이스로 처음 실행한 경우, 현재 로그인한 계정을 최초 관리자로 등록해 평가 항목과 역할을 관리할 수 있습니다. (등록 후 1회만 허용됩니다.)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={claimingAdmin}
                  onClick={async () => {
                    setClaimingAdmin(true);
                    setAppError(null);
                    try {
                      await claimFirstRunAdmin(profile.uid);
                      await refreshAll();
                      setActiveTab('admin');
                    } catch (err) {
                      setAppError(
                        err instanceof Error ? err.message : '초기 관리자 등록에 실패했습니다.'
                      );
                    } finally {
                      setClaimingAdmin(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-md hover:bg-blue-900 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {claimingAdmin ? '등록 중...' : '이 계정을 최초 관리자로 등록'}
                </button>
              </div>
            )}

            {loadingData && !profile ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <ClipboardList className="w-4 h-4" aria-hidden="true" />
                  <span>평가 항목과 저장된 기록을 불러오는 중입니다...</span>
                </div>
                <div className="h-24 bg-slate-100 rounded" />
                <div className="h-40 bg-slate-100 rounded" />
              </div>
            ) : profile ? (
              <>
                {activeTab === 'teacher' && (
                  <TeacherEvaluationForm
                    currentUser={profile}
                    categories={categories}
                    items={items}
                    myEvaluations={myEvaluations}
                    onRefresh={refreshAll}
                    onNavigateAdmin={canAccessAdmin ? () => setActiveTab('admin') : undefined}
                  />
                )}

                {activeTab === 'reviewer' && canAccessReviewer && (
                  <ReviewerRankingBoard
                    currentUser={profile}
                    categories={categories}
                    items={items}
                    evaluations={allEvaluations}
                    onRefresh={refreshAll}
                  />
                )}

                {activeTab === 'admin' && canAccessAdmin && (
                  <AdminRubricManager
                    currentUser={profile}
                    categories={categories}
                    items={items}
                    users={allUsers}
                    roleInvites={roleInvites}
                    evaluations={allEvaluations}
                    onRefresh={refreshAll}
                    onNavigateTeacher={() => setActiveTab('teacher')}
                    onSignOutAfterReset={handleLogout}
                  />
                )}
              </>
            ) : null}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <span>성과급 등급 산정을 위한 교원평가 정량평가 입력기 · 개인정보 최소 수집 및 역할 기반 접근 통제 적용</span>
          <button
            type="button"
            onClick={() => setAssumptionsOpen(true)}
            className="text-slate-700 hover:text-slate-900 underline self-start sm:self-auto"
          >
            운용 가정 및 미구현 범위 안내
          </button>
        </div>
      </footer>

      <AssumptionsModal open={assumptionsOpen} onClose={() => setAssumptionsOpen(false)} />
    </div>
  );
}
