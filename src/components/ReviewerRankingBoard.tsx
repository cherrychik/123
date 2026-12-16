import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Download,
  FileSearch,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { batchSaveRanks, submitReviewAndRank } from '../lib/evaluationService';
import {
  FIELD_LIMITS,
  STATUS_LABELS,
  type EvaluationStatus,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
  type UserProfile,
} from '../types/evaluation';

interface ReviewerRankingBoardProps {
  currentUser: UserProfile;
  categories: RubricCategory[];
  items: RubricItem[];
  evaluations: TeacherEvaluation[];
  onRefresh: () => Promise<void>;
}

type StatusFilter = 'all' | 'submitted' | 'reviewed' | 'revision_requested';

export function ReviewerRankingBoard({
  currentUser,
  categories,
  items,
  evaluations,
  onRefresh,
}: ReviewerRankingBoardProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [rankInput, setRankInput] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const visibleList = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return evaluations
      .filter((e) => {
        if (filter === 'all') return e.status !== 'draft';
        return e.status === filter;
      })
      .filter((e) => (!q ? true : e.teacherName.toLowerCase().includes(q)))
      .sort((a, b) => {
        if (a.reviewerRank > 0 && b.reviewerRank > 0) {
          return a.reviewerRank - b.reviewerRank;
        }
        if (a.reviewerRank > 0) return -1;
        if (b.reviewerRank > 0) return 1;
        return b.totalScore - a.totalScore;
      });
  }, [evaluations, filter, searchText]);

  const selectedEval = useMemo(
    () => evaluations.find((e) => e.id === selectedId) ?? visibleList[0] ?? null,
    [evaluations, selectedId, visibleList]
  );

  React.useEffect(() => {
    if (selectedEval) {
      setCommentInput(selectedEval.reviewerComment ?? '');
      setRankInput(selectedEval.reviewerRank ?? 0);
    }
  }, [selectedEval]);

  const rankablePool = useMemo(
    () => evaluations.filter((e) => e.status === 'submitted' || e.status === 'reviewed'),
    [evaluations]
  );

  const handleAutoRank = async () => {
    if (rankablePool.length === 0) {
      setFeedback({
        type: 'err',
        text: '순위를 산정할 수 있는 제출 완료/검토 완료 자료가 없습니다.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const sorted = [...rankablePool].sort((a, b) => b.totalScore - a.totalScore);
      let currentRank = 0;
      let prevScore: number | null = null;

      const updates = sorted.map((ev, idx) => {
        if (prevScore === null || ev.totalScore < prevScore) {
          currentRank = idx + 1;
          prevScore = ev.totalScore;
        }
        return {
          evaluationId: ev.id,
          reviewerRank: currentRank,
          status: ev.status,
          reviewerComment: ev.reviewerComment ?? '',
        };
      });

      await batchSaveRanks(updates, currentUser.uid);
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: `제출·검토 완료 자료 ${updates.length}건에 대해 총점 기준 동점자 포함 순위를 자동 산정해 저장했습니다.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '자동 순위 저장 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSingleReview = async (
    nextStatus: Extract<EvaluationStatus, 'reviewed' | 'revision_requested'>
  ) => {
    if (!selectedEval) return;
    if (nextStatus === 'revision_requested' && !commentInput.trim()) {
      setFeedback({
        type: 'err',
        text: '보완 요청(반려) 시 교사에게 전달할 검토 의견을 입력해 주세요.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await submitReviewAndRank({
        evaluationId: selectedEval.id,
        status: nextStatus,
        reviewerComment: commentInput,
        reviewerRank: nextStatus === 'revision_requested' ? 0 : rankInput,
        reviewerUid: currentUser.uid,
      });
      await onRefresh();
      setFeedback({
        type: 'ok',
        text:
          nextStatus === 'reviewed'
            ? `${selectedEval.teacherName} 교원의 평가 자료를 검토 완료 처리했습니다.`
            : `${selectedEval.teacherName} 교원에게 보완 요청(반려)을 전달했습니다.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '검토 처리 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['순위', '교원성명', '작성일', '구분', '총점', '만점', '상태', '검토의견'];
    const rows = visibleList.map((ev) => [
      ev.reviewerRank > 0 ? String(ev.reviewerRank) : '미정',
      ev.teacherName,
      ev.evaluationDate,
      ev.isDemo ? '가상모형' : '실제제출',
      String(ev.totalScore),
      String(ev.maxPossibleScore),
      STATUS_LABELS[ev.status],
      (ev.reviewerComment || '').replace(/"/g, '""'),
    ]);
    const csvBody = [header, ...rows]
      .map((cols) => cols.map((c) => `"${c}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `교원_정량평가_순위집계_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusLabel = (status: EvaluationStatus) => {
    if (status === 'reviewed') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {STATUS_LABELS[status]}
        </span>
      );
    }
    if (status === 'revision_requested') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          {STATUS_LABELS[status]}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-blue-800 font-medium">
        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
        {STATUS_LABELS[status]}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Reviewer Action Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">제출 자료 검토 및 순위 산정</h2>
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              검토자·관리자 전용 열람
            </span>
          </div>
          <p className="text-xs text-slate-600">
            교원별 근거자료와 서명을 확인한 뒤 검토 완료 또는 보완 요청을 처리하고, 동점자 포함 총점 순위를 산정합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy || rankablePool.length === 0}
            onClick={handleAutoRank}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-4 h-4" aria-hidden="true" />
            총점 기준 자동 순위 산정
          </button>
          <button
            type="button"
            disabled={visibleList.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            CSV 내보내기
          </button>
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

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              ['all', '전체 제출'],
              ['submitted', '검토 대기'],
              ['reviewed', '검토 완료'],
              ['revision_requested', '보완 요청'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="교원 성명 검색"
            aria-label="교원 성명 검색"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
      </div>

      {/* Main Split View: Ranking Table (left) + Detail Inspector (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {visibleList.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileSearch className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-800">표시할 제출 평가 자료가 없습니다</p>
              <p className="text-xs text-slate-500">
                교사가 평가를 최종 제출하거나 관리자가 가상 모형 데이터를 생성하면 이곳에 집계됩니다.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 font-medium">순위</th>
                    <th className="py-3 px-3 font-medium">교원 성명</th>
                    <th className="py-3 px-3 font-medium">작성일</th>
                    <th className="py-3 px-3 font-medium text-right">총점 / 만점</th>
                    <th className="py-3 px-3 font-medium">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleList.map((ev) => {
                    const active = selectedEval?.id === ev.id;
                    return (
                      <tr
                        key={ev.id}
                        onClick={() => setSelectedId(ev.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-3 font-mono-num font-semibold text-slate-900">
                          {ev.reviewerRank > 0 ? `${ev.reviewerRank}위` : '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{ev.teacherName}</div>
                          {ev.isDemo && (
                            <div className="text-xs text-slate-500">가상 모형 데이터</div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-xs text-slate-600">
                          {ev.evaluationDate}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right font-semibold text-slate-900">
                          {ev.totalScore}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            / {ev.maxPossibleScore}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          {renderStatusLabel(ev.status)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Detailed Inspection & Rank Override */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          {!selectedEval ? (
            <div className="py-12 text-center text-sm text-slate-500">
              좌측 목록에서 교원 평가 자료를 선택하면 문항별 근거자료와 서명을 확인할 수 있습니다.
            </div>
          ) : (
            <>
              <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {selectedEval.teacherName}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
                    <span>작성일 {selectedEval.evaluationDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedEval.isDemo ? '가상 모형' : '실제 제출'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{STATUS_LABELS[selectedEval.status]}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-500">제출 총점</div>
                  <div className="text-xl font-bold font-mono-num text-blue-800">
                    {selectedEval.totalScore}점
                  </div>
                </div>
              </div>

              {/* Per-Item Evidence Audit */}
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {categories.map((cat) => {
                  const catItems = items.filter((it) => it.categoryId === cat.id);
                  if (catItems.length === 0) return null;
                  return (
                    <div key={cat.id} className="space-y-2">
                      <div className="text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded">
                        {cat.title}
                      </div>
                      {catItems.map((it) => {
                        const resp = selectedEval.responses?.[it.id];
                        return (
                          <div key={it.id} className="px-2.5 py-2 border border-slate-200 rounded-md space-y-1">
                            <div className="flex items-start justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-900">{it.title}</span>
                              <span className="font-mono-num font-semibold text-blue-800 shrink-0">
                                {resp?.score ?? 0} / {it.maxScore}점
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                              근거: {resp?.evidence || '미입력'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* Signature Preview */}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>제출 전자 서명</span>
                  <span>확인 성명: {selectedEval.signatureName || '미입력'}</span>
                </div>
                <div className="border border-slate-200 rounded bg-slate-50 p-2">
                  <svg viewBox="0 0 360 100" className="w-full aspect-[18/5]" role="img" aria-label="제출자 서명 미리보기">
                    {selectedEval.signatureSvgPath?.startsWith('TEXT_STAMP:') ? (
                      <g>
                        <text x="152" y="56" textAnchor="middle" fill="#0f172a" fontSize="20" fontWeight="600">
                          {selectedEval.signatureSvgPath.slice('TEXT_STAMP:'.length)}
                        </text>
                        <rect
                          x="222"
                          y="30"
                          width="38"
                          height="38"
                          rx="6"
                          fill="none"
                          stroke="#b91c1c"
                          strokeWidth="2"
                        />
                        <text x="241" y="54" textAnchor="middle" fill="#b91c1c" fontSize="15" fontWeight="700">
                          인
                        </text>
                      </g>
                    ) : selectedEval.signatureSvgPath ? (
                      <path
                        d={selectedEval.signatureSvgPath}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <text x="180" y="54" textAnchor="middle" fill="#94a3b8" fontSize="12">
                        서명 없음
                      </text>
                    )}
                  </svg>
                </div>
              </div>

              {/* Review Decision & Manual Rank Input */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="reviewer-rank-input" className="block text-xs font-medium text-slate-700">
                      확정 순위 (0=미정)
                    </label>
                    <input
                      id="reviewer-rank-input"
                      type="number"
                      min={0}
                      max={10000}
                      value={rankInput}
                      onChange={(e) => setRankInput(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="reviewer-comment-input" className="block text-xs font-medium text-slate-700">
                      검토 의견 (반려 시 필수)
                    </label>
                    <input
                      id="reviewer-comment-input"
                      type="text"
                      maxLength={FIELD_LIMITS.reviewerCommentMax}
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      placeholder="근거 확인 완료 또는 보완 필요 사유"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy || selectedEval.status === 'draft'}
                    onClick={() => handleSingleReview('revision_requested')}
                    className="px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 disabled:opacity-50 transition-colors"
                  >
                    보완 요청(반려)
                  </button>
                  <button
                    type="button"
                    disabled={busy || selectedEval.status === 'draft'}
                    onClick={() => handleSingleReview('reviewed')}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                  >
                    검토 완료 확정
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
