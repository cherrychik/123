import React, { useEffect } from 'react';
import { X, Info } from 'lucide-react';

interface AssumptionsModalProps {
  open: boolean;
  onClose: () => void;
}

export function AssumptionsModal({ open, onClose }: AssumptionsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assumptions-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2 text-slate-900">
            <Info className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
            <h2 id="assumptions-modal-title" className="text-lg font-semibold">
              설계서 기준 운용 가정 및 기능 제한 안내
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">1. 사용 순서(미정 항목에 대한 기본 운영 가정)</h3>
            <p>
              설계서의 사용 순서 항목이 미정이므로, 학교 행정 절차에 맞춰 다음 3단계 기본 모형으로 구현했습니다.
            </p>
            <ol className="list-decimal list-inside space-y-1 text-slate-600 pl-1">
              <li>관리자: 평가 항목, 항목별 문항, 선택 배점을 설정합니다.</li>
              <li>사용자(교사): 문항별 점수를 선택하고 근거자료·날짜·서명을 작성해 제출합니다.</li>
              <li>검토자: 제출 자료와 근거를 확인한 뒤 검토 완료 또는 보완 요청(반려)을 처리하고 순위를 산정합니다.</li>
            </ol>
          </section>

          <section className="space-y-1.5 pt-3 border-t border-slate-100">
            <h3 className="font-semibold text-slate-900">2. 오입력·문제 발생 시 복구 정책(미정 항목 보완)</h3>
            <ul className="list-disc list-inside space-y-1 text-slate-600 pl-1">
              <li>제출 전에는 &ldquo;임시 저장&rdquo;으로 언제든 수정할 수 있습니다.</li>
              <li>제출 후라도 검토자가 검토 완료를 확정하기 전에는 &ldquo;제출 회수(수정하기)&rdquo;로 되돌릴 수 있습니다.</li>
              <li>검토자가 이상을 발견하면 &ldquo;보완 요청(반려)&rdquo; 사유를 남겨 교사에게 재입력을 요청할 수 있습니다.</li>
              <li>개인정보 삭제 요청을 위해 작성자는 본인 기록을 직접 삭제할 수 있습니다.</li>
            </ul>
          </section>

          <section className="space-y-1.5 pt-3 border-t border-slate-100">
            <h3 className="font-semibold text-slate-900">3. 등급 산정 범위 및 개인정보 보호 제한</h3>
            <ul className="list-disc list-inside space-y-1 text-slate-600 pl-1">
              <li>성과급 등급별(S/A/B 등) 인원 비율과 차등지급률은 학교별 규정 확인이 필요하므로 자동 등급 분할은 제외하고 <strong>총점·순위 산정</strong>까지만 제공합니다.</li>
              <li>일반 교사는 본인의 입력 자료만 열람·수정할 수 있으며, 타 교사의 자료는 관리자·검토자만 조회할 수 있도록 서버 보안 규칙으로 차단됩니다.</li>
              <li>예시 데이터는 모두 가상 교원 모형(김가상·이예시·박모형)이며 실제 학생·교사 정보는 포함되지 않습니다.</li>
            </ul>
          </section>
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
