import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Edit3,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  clearAllEvaluations,
  clearDemoEvaluations,
  deleteCategoryWithItems,
  deleteRoleInvite,
  deleteRubricItem,
  resetEntireSchoolData,
  saveCategory,
  saveRoleInvite,
  saveRubricItem,
  seedSampleRubricAndDemoData,
  updateUserRole,
} from '../lib/evaluationService';
import { exportEvaluationsToExcel } from '../lib/excelExport';
import {
  FIELD_LIMITS,
  ROLE_LABELS,
  type RoleInvite,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
  type UserProfile,
  type UserRole,
} from '../types/evaluation';

interface AdminRubricManagerProps {
  currentUser: UserProfile;
  categories: RubricCategory[];
  items: RubricItem[];
  users: UserProfile[];
  roleInvites: RoleInvite[];
  evaluations: TeacherEvaluation[];
  onRefresh: () => Promise<void>;
  onNavigateTeacher?: () => void;
  onSignOutAfterReset?: () => Promise<void>;
}

export function AdminRubricManager({
  currentUser,
  categories,
  items,
  users,
  roleInvites,
  evaluations,
  onRefresh,
  onNavigateTeacher,
  onSignOutAfterReset,
}: AdminRubricManagerProps) {
  const [catForm, setCatForm] = useState<{ id?: string; title: string; description: string; order: number }>({
    title: '',
    description: '',
    order: categories.length + 1,
  });
  const [itemForm, setItemForm] = useState<{
    id?: string;
    categoryId: string;
    title: string;
    criteria: string;
    scoreOptionsText: string;
    order: number;
  }>({
    categoryId: categories[0]?.id ?? '',
    title: '',
    criteria: '',
    scoreOptionsText: '20, 15, 10, 5',
    order: items.length + 1,
  });

  const [busy, setBusy] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<RubricCategory | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('admin');
  const [includeDemoInExcel, setIncludeDemoInExcel] = useState(() =>
    evaluations.length > 0 && evaluations.every((e) => e.isDemo)
  );
  const [resetModalMode, setResetModalMode] = useState<'none' | 'evaluations_only' | 'full_reset'>('none');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetAdminClaim, setResetAdminClaim] = useState(false);

  const catFormRef = React.useRef<HTMLFormElement | null>(null);
  const catTitleInputRef = React.useRef<HTMLInputElement | null>(null);
  const itemFormRef = React.useRef<HTMLFormElement | null>(null);
  const itemTitleInputRef = React.useRef<HTMLInputElement | null>(null);

  const startEditCategory = (cat: RubricCategory) => {
    setFeedback(null);
    setCatForm({
      id: cat.id,
      title: cat.title,
      description: cat.description,
      order: cat.order,
    });
    requestAnimationFrame(() => {
      catFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      catTitleInputRef.current?.focus();
    });
  };

  const startEditItem = (it: RubricItem) => {
    setFeedback(null);
    setItemForm({
      id: it.id,
      categoryId: it.categoryId,
      title: it.title,
      criteria: it.criteria,
      scoreOptionsText: it.scoreOptions.join(', '),
      order: it.order,
    });
    requestAnimationFrame(() => {
      itemFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      itemTitleInputRef.current?.focus();
    });
  };

  React.useEffect(() => {
    if (!itemForm.categoryId && categories.length > 0) {
      setItemForm((prev) => ({ ...prev, categoryId: categories[0].id }));
    }
  }, [categories, itemForm.categoryId]);

  const totalMaxScore = items.reduce((sum, it) => sum + (Number(it.maxScore) || 0), 0);
  const demoCount = evaluations.filter((e) => e.isDemo).length;
  const realCount = evaluations.length - demoCount;
  const excelTargetCount = includeDemoInExcel ? evaluations.length : realCount;

  React.useEffect(() => {
    if (realCount === 0 && demoCount > 0) {
      setIncludeDemoInExcel(true);
    }
  }, [realCount, demoCount]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const isEdit = Boolean(catForm.id);
      const savedCategoryId = await saveCategory(catForm, currentUser.uid);
      setCatForm({ title: '', description: '', order: categories.length + (isEdit ? 1 : 2) });
      if (!isEdit) {
        setItemForm((prev) => ({ ...prev, categoryId: savedCategoryId }));
      }
      await onRefresh();
      setFeedback({ type: 'ok', text: isEdit ? '평가 항목을 수정했습니다.' : '새 평가 항목을 추가했습니다.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '항목 저장 중 오류가 발생했습니다.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (!itemForm.categoryId) {
        throw new Error('먼저 평가 항목을 선택하거나 생성해 주세요.');
      }
      const parsedScores = itemForm.scoreOptionsText
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0);

      if (parsedScores.length === 0) {
        throw new Error('선택 배점을 쉼표로 구분된 숫자로 입력해 주세요 (예: 20, 15, 10).');
      }

      await saveRubricItem(
        {
          id: itemForm.id,
          categoryId: itemForm.categoryId,
          title: itemForm.title,
          criteria: itemForm.criteria,
          scoreOptions: parsedScores,
          order: itemForm.order,
        },
        currentUser.uid
      );
      setItemForm({
        categoryId: itemForm.categoryId,
        title: '',
        criteria: '',
        scoreOptionsText: '20, 15, 10, 5',
        order: items.length + 2,
      });
      await onRefresh();
      setFeedback({ type: 'ok', text: itemForm.id ? '문항과 배점을 수정했습니다.' : '새 문항을 추가했습니다.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '문항 저장 중 오류가 발생했습니다.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async () => {
    if (!confirmDeleteCat) return;
    setBusy(true);
    setFeedback(null);
    try {
      const childIds = items.filter((i) => i.categoryId === confirmDeleteCat.id).map((i) => i.id);
      await deleteCategoryWithItems(confirmDeleteCat.id, childIds);
      setConfirmDeleteCat(null);
      await onRefresh();
      setFeedback({ type: 'ok', text: '선택한 항목과 하위 문항을 삭제했습니다.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '항목 삭제 실패' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteRubricItem(itemId);
      await onRefresh();
      setFeedback({ type: 'ok', text: '문항을 삭제했습니다.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '문항 삭제 실패' });
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await seedSampleRubricAndDemoData(currentUser.uid);
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: '기본 평가표(3개 항목, 6개 문항)와 가상 교원 모형 데이터(3건)를 저장했습니다.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '예시 데이터 생성 실패' });
    } finally {
      setBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const removed = await clearDemoEvaluations(evaluations);
      await onRefresh();
      setFeedback({ type: 'ok', text: `가상 모형 평가 데이터 ${removed}건을 삭제했습니다.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '가상 데이터 삭제 실패' });
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (targetUid: string, nextRole: UserRole) => {
    setBusy(true);
    setFeedback(null);
    try {
      await updateUserRole(targetUid, nextRole);
      await onRefresh();
      setFeedback({ type: 'ok', text: '사용자 역할을 변경했습니다.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : '역할 변경 실패' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await saveRoleInvite(inviteEmail, inviteRole, currentUser.uid);
      setInviteEmail('');
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: '이메일 기준 사전 권한을 등록했습니다. 해당 사용자가 Google 로그인 시 즉시 적용됩니다.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '사전 권한 등록 실패',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteInvite = async (email: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteRoleInvite(email);
      await onRefresh();
      setFeedback({ type: 'ok', text: '사전 권한 등록을 해제했습니다.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '사전 권한 해제 실패',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = async (forceIncludeDemo?: boolean) => {
    setExportingExcel(true);
    setFeedback(null);
    try {
      const includeDemo =
        typeof forceIncludeDemo === 'boolean'
          ? forceIncludeDemo
          : includeDemoInExcel || (realCount === 0 && demoCount > 0);
      const { fileName, exportedCount } = await exportEvaluationsToExcel({
        evaluations,
        categories,
        items,
        includeDemo,
      });
      setFeedback({
        type: 'ok',
        text: `총 ${exportedCount}건의 사용자별 시트·응답·서명을 엑셀 파일(${fileName})로 저장했습니다.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '엑셀 파일 생성 중 오류가 발생했습니다.',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const openResetModal = (mode: 'evaluations_only' | 'full_reset') => {
    setFeedback(null);
    setResetConfirmText('');
    setResetAdminClaim(false);
    setResetModalMode(mode);
  };

  const closeResetModal = () => {
    if (busy) return;
    setResetModalMode('none');
    setResetConfirmText('');
    setResetAdminClaim(false);
  };

  const handleConfirmReset = async () => {
    if (resetModalMode === 'none') return;
    const expectedPhrase = resetModalMode === 'evaluations_only' ? '내역 삭제' : '전체 삭제';
    if (resetConfirmText.trim() !== expectedPhrase) return;

    setBusy(true);
    setFeedback(null);
    try {
      if (resetModalMode === 'evaluations_only') {
        const deleted = await clearAllEvaluations();
        setResetModalMode('none');
        setResetConfirmText('');
        await onRefresh();
        setFeedback({
          type: 'ok',
          text: `평가 제출 내역 ${deleted}건을 모두 삭제했습니다. 평가 기준표와 사용자 역할은 유지되었습니다.`,
        });
      } else {
        const summary = await resetEntireSchoolData(currentUser.uid, resetAdminClaim);
        setResetModalMode('none');
        setResetConfirmText('');
        if (resetAdminClaim && onSignOutAfterReset) {
          await onSignOutAfterReset();
          return;
        }
        await onRefresh();
        setFeedback({
          type: 'ok',
          text: `전체 초기화를 완료했습니다 (평가 내역 ${summary.evaluationsDeleted}건, 문항 ${summary.itemsDeleted}개, 항목 ${summary.categoriesDeleted}개, 사전 초대 ${summary.invitesDeleted}건, 타인 계정 ${summary.usersDeleted}건 삭제).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '데이터 초기화 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Summary & Quick Seeder Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">평가 항목·문항·배점 관리자 설정</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 font-mono-num">
            <span>항목 {categories.length}개</span>
            <span aria-hidden="true">·</span>
            <span>문항 {items.length}개</span>
            <span aria-hidden="true">·</span>
            <span>총 만점 기준 {totalMaxScore}점</span>
            <span aria-hidden="true">·</span>
            <span>평가 기록 {evaluations.length}건 (모형 {demoCount}건)</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {categories.length > 0 && items.length > 0 && onNavigateTeacher && (
            <button
              type="button"
              onClick={onNavigateTeacher}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
            >
              <span>평가 입력 화면으로 이동</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" aria-hidden="true" />
            테스트용 예시 평가표·가상 데이터 추가
          </button>
          {demoCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleClearDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              가상 데이터 삭제
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-md border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Inline Delete Category Confirmation */}
      {confirmDeleteCat && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-rose-900">
            <strong>{confirmDeleteCat.title}</strong> 항목과 포함된 하위 문항을 모두 삭제하시겠습니까?
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDeleteCat(null)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDeleteCategory}
              className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 rounded-md hover:bg-rose-800"
            >
              삭제 확정
            </button>
          </div>
        </div>
      )}

      {/* Two-Column Forms: Category Builder + Item Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          ref={catFormRef}
          onSubmit={handleSaveCategory}
          className={`scroll-mt-24 bg-white border rounded-lg p-5 space-y-4 transition-colors ${
            catForm.id ? 'border-blue-700 ring-2 ring-blue-100' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {catForm.id ? '평가 항목 수정 중' : '평가 항목 추가'}
            </h3>
            {catForm.id && (
              <button
                type="button"
                onClick={() => setCatForm({ title: '', description: '', order: categories.length + 1 })}
                className="text-xs text-slate-600 hover:text-slate-900 underline"
              >
                수정 취소
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor="cat-title" className="block text-xs font-medium text-slate-700">
                항목명 (필수)
              </label>
              <input
                ref={catTitleInputRef}
                id="cat-title"
                type="text"
                required
                maxLength={FIELD_LIMITS.categoryTitleMax}
                value={catForm.title}
                onChange={(e) => setCatForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="예: 1. 수업 및 생활지도 실적"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cat-order" className="block text-xs font-medium text-slate-700">
                정렬 순서
              </label>
              <input
                id="cat-order"
                type="number"
                min={0}
                max={FIELD_LIMITS.orderMax}
                value={catForm.order}
                onChange={(e) => setCatForm((p) => ({ ...p, order: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="cat-desc" className="block text-xs font-medium text-slate-700">
              항목 안내 설명
            </label>
            <input
              id="cat-desc"
              type="text"
              maxLength={FIELD_LIMITS.categoryDescMax}
              value={catForm.description}
              onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="평가 대상 범위와 기본 지침을 입력하세요."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {catForm.id ? '항목 저장' : '항목 추가'}
            </button>
          </div>
        </form>

        <form
          ref={itemFormRef}
          onSubmit={handleSaveItem}
          className={`scroll-mt-24 bg-white border rounded-lg p-5 space-y-4 transition-colors ${
            itemForm.id ? 'border-blue-700 ring-2 ring-blue-100' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {itemForm.id ? '문항 및 배점 수정 중' : '항목별 문항 및 배점 추가'}
            </h3>
            {itemForm.id && (
              <button
                type="button"
                onClick={() =>
                  setItemForm({
                    categoryId: categories[0]?.id ?? '',
                    title: '',
                    criteria: '',
                    scoreOptionsText: '20, 15, 10, 5',
                    order: items.length + 1,
                  })
                }
                className="text-xs text-slate-600 hover:text-slate-900 underline"
              >
                수정 취소
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor="item-cat" className="block text-xs font-medium text-slate-700">
                소속 평가 항목 (필수)
              </label>
              <select
                id="item-cat"
                required
                value={itemForm.categoryId}
                onChange={(e) => setItemForm((p) => ({ ...p, categoryId: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
              >
                {categories.length === 0 && <option value="">먼저 평가 항목을 추가하세요</option>}
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="item-order" className="block text-xs font-medium text-slate-700">
                정렬 순서
              </label>
              <input
                id="item-order"
                type="number"
                min={0}
                max={FIELD_LIMITS.orderMax}
                value={itemForm.order}
                onChange={(e) => setItemForm((p) => ({ ...p, order: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="item-title" className="block text-xs font-medium text-slate-700">
              문항 내용 (필수)
            </label>
            <input
              ref={itemTitleInputRef}
              id="item-title"
              type="text"
              required
              maxLength={FIELD_LIMITS.itemTitleMax}
              value={itemForm.title}
              onChange={(e) => setItemForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="예: 수업 공개 및 동료 장학 참여 횟수"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="item-scores" className="block text-xs font-medium text-slate-700">
                선택 배점 목록 (쉼표 구분, 최대 10개)
              </label>
              <input
                id="item-scores"
                type="text"
                required
                value={itemForm.scoreOptionsText}
                onChange={(e) => setItemForm((p) => ({ ...p, scoreOptionsText: e.target.value }))}
                placeholder="예: 20, 15, 10, 0"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="item-criteria" className="block text-xs font-medium text-slate-700">
                배점 기준 안내
              </label>
              <input
                id="item-criteria"
                type="text"
                maxLength={FIELD_LIMITS.itemCriteriaMax}
                value={itemForm.criteria}
                onChange={(e) => setItemForm((p) => ({ ...p, criteria: e.target.value }))}
                placeholder="예: 3회 이상(20점) / 2회(15점) / 1회(10점)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            ※ 교사가 공문 번호·실적을 직접 기입하는 <strong>근거자료 입력란</strong>은 평가 입력 화면에서 문항마다 자동으로 제공됩니다.
          </p>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={busy || categories.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {itemForm.id ? '문항 저장' : '문항 추가'}
            </button>
          </div>
        </form>
      </div>

      {/* Rubric Hierarchy Overview */}
      <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">현재 구성된 평가 항목 및 문항 목록</h3>
          <span className="text-xs text-slate-500 font-mono-num">총 {items.length}문항</span>
        </div>

        {categories.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">
              아직 등록된 평가 항목이 없습니다. 상단에서 직접 추가하거나 기본 평가표를 불러오세요.
            </p>
          </div>
        ) : (
          categories.map((cat) => {
            const catItems = items.filter((it) => it.categoryId === cat.id);
            const catMax = catItems.reduce((s, it) => s + it.maxScore, 0);
            return (
              <div key={cat.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <span>{cat.title}</span>
                      <span className="text-slate-400 font-normal">·</span>
                      <span className="text-xs font-mono-num text-blue-800 font-medium">
                        소계 만점 {catMax}점
                      </span>
                    </div>
                    {cat.description && (
                      <p className="text-xs text-slate-600 mt-0.5">{cat.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditCategory(cat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCat(cat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      삭제
                    </button>
                  </div>
                </div>

                {catItems.length === 0 ? (
                  <p className="text-xs text-slate-500 pl-2">이 항목에 등록된 문항이 아직 없습니다.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 font-medium">순서</th>
                          <th className="py-2.5 px-3 font-medium">문항</th>
                          <th className="py-2.5 px-3 font-medium">배점 기준</th>
                          <th className="py-2.5 px-3 font-medium">선택 배점</th>
                          <th className="py-2.5 px-3 font-medium text-right">만점</th>
                          <th className="py-2.5 px-3 font-medium text-right">관리</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {catItems.map((it) => (
                          <tr
                            key={it.id}
                            className={itemForm.id === it.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2.5 px-3 font-mono-num text-slate-500">{it.order}</td>
                            <td className="py-2.5 px-3 font-medium text-slate-900">{it.title}</td>
                            <td className="py-2.5 px-3 text-xs text-slate-600">{it.criteria || '—'}</td>
                            <td className="py-2.5 px-3 font-mono-num text-xs text-slate-700">
                              {it.scoreOptions.join(' / ')}점
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-right font-medium text-slate-900">
                              {it.maxScore}점
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => startEditItem(it)}
                                className="text-xs text-blue-800 hover:underline mr-3"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(it.id)}
                                className="text-xs text-rose-700 hover:underline"
                              >
                                삭제
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* User Role Assignment Table + Pre-Authorized Email Invites */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">사용자 역할 권한 관리</h3>
          </div>
          <span className="text-xs text-slate-500 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            서버 보안 규칙으로 역할별 열람 제한 적용
          </span>
        </div>

        <div className="p-5 border-b border-slate-200 bg-slate-50/70 space-y-3">
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-slate-900">
              이메일로 관리자·검토자 사전 지정 (다른 학교 인계 및 공동 운영용)
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              다른 학교 담당자에게 이 프로그램을 공유하거나 공동 관리자·검토자를 추가할 때 상대방의 Google 이메일을 미리 등록하세요. 해당 계정이 처음 로그인할 때 자동으로 지정된 권한이 부여됩니다. (별도 새 데이터베이스로 복제 배포한 경우엔 첫 로그인 사용자가 초기 관리자로 직접 등록할 수 있습니다.)
            </p>
          </div>

          <form onSubmit={handleSaveInvite} className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              required
              maxLength={FIELD_LIMITS.emailMax}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="상대방 Google 이메일 입력 (예: admin@school.kr)"
              aria-label="사전 지정할 Google 이메일"
              className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
            <select
              aria-label="사전 지정할 역할"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as UserRole)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            >
              <option value="admin">관리자</option>
              <option value="reviewer">검토자</option>
              <option value="teacher">교사(사용자)</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              사전 권한 등록
            </button>
          </form>

          {roleInvites.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <div className="text-xs font-medium text-slate-700">사전 등록된 이메일 목록</div>
              <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-md">
                {roleInvites.map((inv) => (
                  <div
                    key={inv.email}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-num text-slate-900 truncate">{inv.email}</span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-medium text-blue-800 shrink-0">{ROLE_LABELS[inv.role]}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteInvite(inv.email)}
                      className="text-rose-700 hover:underline shrink-0"
                    >
                      해제
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">성명</th>
                <th className="py-2.5 px-4 font-medium">소속/부서</th>
                <th className="py-2.5 px-4 font-medium">현재 권한</th>
                <th className="py-2.5 px-4 font-medium text-right">권한 변경</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 px-4 text-center text-slate-500 text-sm">
                    등록된 사용자가 없습니다.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {u.displayName}
                      {u.uid === currentUser.uid && (
                        <span className="ml-2 text-xs text-blue-800 font-normal">(본인)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{u.department || '미입력'}</td>
                    <td className="py-2.5 px-4 text-slate-700">{ROLE_LABELS[u.role]}</td>
                    <td className="py-2.5 px-4 text-right">
                      <select
                        aria-label={`${u.displayName} 역할 선택`}
                        disabled={busy || u.uid === currentUser.uid}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white disabled:bg-slate-100"
                      >
                        <option value="teacher">교사(사용자)</option>
                        <option value="reviewer">검토자</option>
                        <option value="admin">관리자</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Backup Export & Two-Tier Data Reset Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">자료 백업(엑셀 저장) 및 개인정보 초기화</h3>
          </div>
          <span className="text-xs text-slate-500">
            근거자료 보관용 백업 및 평가 종료·타 학교 이관 시 개인정보 정리
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Excel Backup Card */}
          <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/60 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900">
                1. 현재까지 입력 내용 엑셀 저장하기 (.xlsx)
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                첫 번째 시트에 전체 요약표를, 이어지는 시트에 <strong>입력 사용자별 개별 시트</strong>를 생성하여 문항별 선택 점수·근거자료·전자서명 이미지를 함께 저장합니다.
              </p>

              {demoCount > 0 && (
                <label className="inline-flex items-center gap-2 pt-1 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeDemoInExcel}
                    onChange={(e) => setIncludeDemoInExcel(e.target.checked)}
                    className="rounded border-slate-300 text-blue-800 focus:ring-blue-700"
                  />
                  <span>테스트용 가상 모형 데이터({demoCount}건)도 엑셀에 포함하기</span>
                </label>
              )}
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={busy || exportingExcel || excelTargetCount === 0}
                onClick={() => void handleExportExcel()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-50 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                {exportingExcel
                  ? '엑셀 파일 생성 중...'
                  : `현재까지 입력 내용 엑셀 저장하기 (${excelTargetCount}건)`}
              </button>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                ※ 내려받은 엑셀 파일에는 교원의 평가 점수와 서명 이미지가 포함되므로 학교 내부 보안 규정에 따라 안전하게 보관해 주세요.
              </p>
            </div>
          </div>

          {/* Two-tier Data Reset Card */}
          <div className="border border-rose-200 rounded-lg p-5 bg-rose-50/40 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-slate-900">
                  2. 모든 내용 삭제 (평가 종료·학년도 변경·타 학교 인계용)
                </h4>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                상황에 맞게 삭제 범위를 선택할 수 있습니다. 삭제 전 반드시 좌측의 엑셀 저장 기능으로 근거자료를 백업해 주세요.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="bg-white border border-amber-200 rounded-md p-3 flex flex-col justify-between space-y-2.5">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-900">평가 제출 내역만 삭제</div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    교사가 입력한 점수·근거·서명({evaluations.length}건)만 삭제하고 평가 기준표와 역할은 유지합니다.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || evaluations.length === 0}
                  onClick={() => openResetModal('evaluations_only')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 disabled:opacity-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  평가 내역만 삭제
                </button>
              </div>

              <div className="bg-white border border-rose-300 rounded-md p-3 flex flex-col justify-between space-y-2.5">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-rose-900">전체 초기화 (완전 삭제)</div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    평가 내역, 평가 기준표(항목·문항), 사전 초대 목록, 타인 계정 정보까지 모두 지웁니다.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openResetModal('full_reset')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-rose-700 rounded-md hover:bg-rose-800 disabled:opacity-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  모든 내용 삭제
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Two-Step Safety Confirmation Modal */}
      {resetModalMode !== 'none' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-full bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 id="reset-dialog-title" className="text-base font-bold text-slate-900">
                  {resetModalMode === 'evaluations_only'
                    ? '평가 제출 내역만 삭제하시겠습니까?'
                    : '학교 데이터 전체를 완전히 삭제하시겠습니까?'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  한번 삭제한 데이터베이스 기록은 되돌릴 수 없습니다.
                </p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 space-y-2">
              <p className="text-xs font-medium text-amber-950">
                삭제 전에 [현재까지 입력 내용 엑셀 저장하기]로 근거자료를 백업하셨나요?
              </p>
              {evaluations.length > 0 && (
                <button
                  type="button"
                  disabled={exportingExcel || busy}
                  onClick={() => void handleExportExcel(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded hover:bg-emerald-50 disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  {exportingExcel ? '백업 파일 생성 중...' : `지금 엑셀로 먼저 백업하기 (${evaluations.length}건)`}
                </button>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs text-slate-700 space-y-1.5">
              {resetModalMode === 'evaluations_only' ? (
                <>
                  <div>
                    <strong className="text-rose-800">삭제되는 항목:</strong> 교원별 평가 입력 내역, 근거자료, 전자서명, 순위 ({evaluations.length}건)
                  </div>
                  <div>
                    <strong className="text-slate-900">유지되는 항목:</strong> 평가 영역({categories.length}개), 문항({items.length}개), 사용자 역할 및 사전 권한
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <strong className="text-rose-800">삭제되는 항목:</strong> 평가 내역({evaluations.length}건), 평가 영역({categories.length}개), 문항({items.length}개), 사전 초대({roleInvites.length}건), 본인 외 사용자 계정({Math.max(0, users.length - 1)}명)
                  </div>
                  <div>
                    <strong className="text-slate-900">유지되는 항목:</strong> 현재 로그인한 본인 관리자 계정 (아래 옵션 체크 시 초기화 가능)
                  </div>
                </>
              )}
            </div>

            {resetModalMode === 'full_reset' && (
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={resetAdminClaim}
                  onChange={(e) => setResetAdminClaim(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
                />
                <span>
                  <strong>초기 관리자 등록 기록까지 함께 초기화</strong> (다른 학교에 현재 데이터베이스를 그대로 넘겨줄 때 선택 · 삭제 완료 후 자동 로그아웃됩니다)
                </span>
              </label>
            )}

            <div className="space-y-1.5">
              <label htmlFor="reset-confirm-input" className="block text-xs font-medium text-slate-700">
                진행하려면 아래 입력란에{' '}
                <strong className="text-rose-700 font-mono-num">
                  {resetModalMode === 'evaluations_only' ? '내역 삭제' : '전체 삭제'}
                </strong>
                를 정확히 입력해 주세요.
              </label>
              <input
                id="reset-confirm-input"
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder={resetModalMode === 'evaluations_only' ? '내역 삭제' : '전체 삭제'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-rose-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={closeResetModal}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  resetConfirmText.trim() !==
                    (resetModalMode === 'evaluations_only' ? '내역 삭제' : '전체 삭제')
                }
                onClick={() => void handleConfirmReset()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 disabled:opacity-40"
              >
                {busy ? '삭제 중...' : '삭제 실행'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
