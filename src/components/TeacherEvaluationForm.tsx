import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, RotateCcw, Save, Send, Trash2 } from 'lucide-react';
import {
  computeEvaluationTotals,
  deleteEvaluation,
  recallEvaluationToDraft,
  saveTeacherEvaluation,
  todayIsoDate,
} from '../lib/evaluationService';
import {
  FIELD_LIMITS,
  STATUS_LABELS,
  type ItemResponse,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
  type UserProfile,
} from '../types/evaluation';
import { SignaturePad } from './SignaturePad';

interface TeacherEvaluationFormProps {
  currentUser: UserProfile;
  categories: RubricCategory[];
  items: RubricItem[];
  myEvaluations: TeacherEvaluation[];
  onRefresh: () => Promise<void>;
  onNavigateAdmin?: () => void;
}

export function TeacherEvaluationForm({
  currentUser,
  categories,
  items,
  myEvaluations,
  onRefresh,
  onNavigateAdmin,
}: TeacherEvaluationFormProps) {
  const realEvaluation = useMemo(
    () => myEvaluations.find((e) => !e.isDemo) ?? null,
    [myEvaluations]
  );

  const [teacherName, setTeacherName] = useState(currentUser.displayName);
  const [evaluationDate, setEvaluationDate] = useState(todayIsoDate());
  const [responses, setResponses] = useState<Record<string, ItemResponse>>({});
  const [signatureSvgPath, setSignatureSvgPath] = useState('');
  const [signatureName, setSignatureName] = useState(currentUser.displayName);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (realEvaluation) {
      setTeacherName(realEvaluation.teacherName);
      setEvaluationDate(realEvaluation.evaluationDate);
      setResponses(realEvaluation.responses ?? {});
      setSignatureSvgPath(realEvaluation.signatureSvgPath ?? '');
      setSignatureName(realEvaluation.signatureName ?? '');
    } else {
      setTeacherName(currentUser.displayName);
      setEvaluationDate(todayIsoDate());
      setResponses({});
      setSignatureSvgPath('');
      setSignatureName(currentUser.displayName);
    }
  }, [realEvaluation, currentUser.displayName]);

  const currentStatus = realEvaluation?.status ?? 'draft';
  const isLocked = currentStatus === 'submitted' || currentStatus === 'reviewed';

  const { totalScore, maxPossibleScore } = useMemo(
    () => computeEvaluationTotals(items, responses),
    [items, responses]
  );

  const answeredCount = useMemo(
    () =>
      items.filter((item) => {
        const r = responses[item.id];
        return r && typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0;
      }).length,
    [items, responses]
  );

  const handleSelectScore = (itemId: string, score: number) => {
    if (isLocked) return;
    setResponses((prev) => ({
      ...prev,
      [itemId]: {
        score,
        evidence: prev[itemId]?.evidence ?? '',
      },
    }));
  };

  const handleEvidenceChange = (itemId: string, evidence: string) => {
    if (isLocked) return;
    setResponses((prev) => ({
      ...prev,
      [itemId]: {
        score: prev[itemId]?.score ?? -1,
        evidence: evidence.slice(0, FIELD_LIMITS.evidenceMax),
      },
    }));
  };

  const handleSave = async (targetStatus: 'draft' | 'submitted') => {
    setFeedback(null);

    if (!teacherName.trim()) {
      setFeedback({ type: 'err', text: '작성 교원 성명을 입력해 주세요.' });
      return;
    }

    if (!FIELD_LIMITS.dateRegex.test(evaluationDate)) {
      setFeedback({ type: 'err', text: '작성 날짜 형식(YYYY-MM-DD)을 확인해 주세요.' });
      return;
    }

    if (targetStatus === 'submitted') {
      const missingScore = items.find((item) => {
        const r = responses[item.id];
        return !r || typeof r.score !== 'number' || r.score < 0;
      });
      if (missingScore) {
        setFeedback({
          type: 'err',
          text: `미선택 문항이 있습니다: "${missingScore.title}"의 점수를 선택해 주세요.`,
        });
        return;
      }

      const missingEvidence = items.find((item) => {
        const r = responses[item.id];
        return !r || !r.evidence.trim();
      });
      if (missingEvidence) {
        setFeedback({
          type: 'err',
          text: `근거자료가 비어 있습니다: "${missingEvidence.title}"의 근거자료를 입력해 주세요.`,
        });
        return;
      }

      if (!signatureSvgPath.trim() || !signatureName.trim()) {
        setFeedback({
          type: 'err',
          text: '최종 제출 전 하단의 전자 서명과 서명 확인 성명을 모두 입력해 주세요.',
        });
        return;
      }
    }

    setBusy(true);
    try {
      await saveTeacherEvaluation({
        existingId: realEvaluation?.id,
        ownerUid: currentUser.uid,
        teacherName,
        evaluationDate,
        responses,
        items,
        signatureSvgPath,
        signatureName,
        targetStatus,
      });
      await onRefresh();
      setFeedback({
        type: 'ok',
        text:
          targetStatus === 'submitted'
            ? '정량평가 자료를 최종 제출했습니다.'
            : '작성 중인 내용을 임시 저장했습니다.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecall = async () => {
    if (!realEvaluation) return;
    setBusy(true);
    setFeedback(null);
    try {
      await recallEvaluationToDraft(realEvaluation.id);
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: '제출을 회수하여 수정 가능한 작성 중 상태로 되돌렸습니다.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '제출 회수 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!realEvaluation) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteEvaluation(realEvaluation.id);
      setConfirmDelete(false);
      await onRefresh();
      setFeedback({ type: 'ok', text: '내 평가 기록을 삭제했습니다.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '삭제 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (categories.length === 0 || items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">아직 평가 문항이 설정되지 않았습니다</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          관리자가 평가 항목과 문항·배점을 먼저 설정해야 교사 정량평가 점수와 근거자료를 입력할 수 있습니다.
        </p>
        {onNavigateAdmin && (
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors"
          >
            관리자 설정 화면으로 이동
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Sticky Score & Status Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            {currentStatus === 'reviewed' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            )}
            {currentStatus === 'submitted' && (
              <Clock className="w-4 h-4 text-blue-700" aria-hidden="true" />
            )}
            {currentStatus === 'revision_requested' && (
              <AlertCircle className="w-4 h-4 text-amber-700" aria-hidden="true" />
            )}
            <span>현재 상태: {STATUS_LABELS[currentStatus]}</span>
            {realEvaluation?.reviewerRank ? (
              <>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-900 font-semibold">
                  산정 순위 {realEvaluation.reviewerRank}위
                </span>
              </>
            ) : null}
          </div>
          <p className="text-xs text-slate-500">
            종이 서류 없이 문항별 배점 선택과 근거자료 입력만으로 총점이 자동 계산됩니다.
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
          <div className="text-right">
            <div className="text-xs text-slate-500">응답 진행</div>
            <div className="text-base font-semibold font-mono-num text-slate-900">
              {answeredCount} / {items.length}문항
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200" aria-hidden="true" />
          <div className="text-right">
            <div className="text-xs text-slate-500">자동 합산 총점</div>
            <div className="text-2xl font-bold font-mono-num text-blue-800">
              {totalScore} <span className="text-sm font-normal text-slate-500">/ {maxPossibleScore}점</span>
            </div>
          </div>
        </div>
      </div>

      {/* Reviewer Feedback Banner on Revision Request or Review Complete */}
      {realEvaluation?.reviewerComment && (
        <div
          className={`rounded-lg border p-4 text-sm space-y-1 ${
            currentStatus === 'revision_requested'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          <div className="font-semibold">
            {currentStatus === 'revision_requested' ? '검토자 보완 요청 사유' : '검토자 확인 의견'}
          </div>
          <p className="leading-relaxed">{realEvaluation.reviewerComment}</p>
        </div>
      )}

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

      {/* Teacher Identity & Date */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">평가자 기본 정보</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="eval-teacher-name" className="block text-xs font-medium text-slate-700">
              성명 (필수)
            </label>
            <input
              id="eval-teacher-name"
              type="text"
              disabled={isLocked}
              maxLength={FIELD_LIMITS.teacherNameMax}
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="성명을 입력하세요"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="eval-date" className="block text-xs font-medium text-slate-700">
              작성 날짜 (필수)
            </label>
            <input
              id="eval-date"
              type="date"
              disabled={isLocked}
              value={evaluationDate}
              onChange={(e) => setEvaluationDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-blue-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>
      </section>

      {/* Evaluation Categories & Questions */}
      {categories.map((cat) => {
        const catItems = items.filter((it) => it.categoryId === cat.id);
        if (catItems.length === 0) return null;
        const catTotals = computeEvaluationTotals(catItems, responses);

        return (
          <section key={cat.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{cat.title}</h3>
                {cat.description && <p className="text-xs text-slate-600 mt-0.5">{cat.description}</p>}
              </div>
              <div className="text-sm font-semibold font-mono-num text-slate-900 whitespace-nowrap shrink-0">
                항목 소계 {catTotals.totalScore} / {catTotals.maxPossibleScore}점
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {catItems.map((item) => {
                const currentResp = responses[item.id];
                const selectedScore = currentResp?.score;
                const evidence = currentResp?.evidence ?? '';

                return (
                  <div key={item.id} className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {item.order}. {item.title}
                        </div>
                        {item.criteria && (
                          <p className="text-xs text-slate-600 leading-relaxed">{item.criteria}</p>
                        )}
                      </div>
                      <div className="text-xs font-mono-num text-slate-500 whitespace-nowrap shrink-0">
                        배점 상한 {item.maxScore}점
                      </div>
                    </div>

                    {/* Score Radio Group */}
                    <div
                      role="radiogroup"
                      aria-label={`${item.title} 점수 선택`}
                      className="flex flex-wrap gap-2"
                    >
                      {item.scoreOptions.map((opt) => {
                        const isSelected = selectedScore === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={isLocked}
                            onClick={() => handleSelectScore(item.id, opt)}
                            className={`px-4 py-2 text-sm font-mono-num font-medium rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0 ${
                              isSelected
                                ? 'bg-blue-800 text-white border-blue-800'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            } disabled:opacity-70`}
                          >
                            {opt}점
                          </button>
                        );
                      })}
                    </div>

                    {/* Evidence Input */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`evidence-${item.id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          근거자료 입력 (공문 번호·실적 등 직접 입력)
                        </label>
                        <span className="text-xs font-mono-num text-slate-400">
                          {evidence.length}/{FIELD_LIMITS.evidenceMax}
                        </span>
                      </div>
                      <textarea
                        id={`evidence-${item.id}`}
                        rows={2}
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.evidenceMax}
                        value={evidence}
                        onChange={(e) => handleEvidenceChange(item.id, e.target.value)}
                        placeholder="예: 교내 수업나눔 주간 공문 #2026-14, 나이스 연수이수 대장 확인 등"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 disabled:bg-slate-50 disabled:text-slate-600"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* Signature Section */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <SignaturePad
          svgPath={signatureSvgPath}
          signatureName={signatureName}
          teacherName={teacherName}
          disabled={isLocked}
          onChangePath={setSignatureSvgPath}
          onChangeName={setSignatureName}
        />
      </section>

      {/* Delete Confirmation Banner */}
      {confirmDelete && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-rose-900">
            작성한 정량평가 기록과 전자 서명을 영구 삭제하시겠습니까? 삭제 후 복구할 수 없습니다.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 rounded-md hover:bg-rose-800"
            >
              삭제 확정
            </button>
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {realEvaluation && currentStatus !== 'reviewed' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              내 평가 기록 삭제
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {currentStatus === 'submitted' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRecall}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              제출 회수(수정하기)
            </button>
          )}

          {!isLocked && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSave('draft')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                임시 저장
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSave('submitted')}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 disabled:opacity-50 transition-colors"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                최종 제출
              </button>
            </>
          )}

          {currentStatus === 'reviewed' && (
            <span className="text-sm text-emerald-800 font-medium">
              검토 완료되어 수정이 잠금 처리되었습니다.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
