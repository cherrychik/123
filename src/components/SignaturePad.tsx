import React, { useRef, useState } from 'react';
import { Eraser, PenTool, Type } from 'lucide-react';
import { FIELD_LIMITS } from '../types/evaluation';

interface SignaturePadProps {
  svgPath: string;
  signatureName: string;
  teacherName: string;
  disabled?: boolean;
  onChangePath: (path: string) => void;
  onChangeName: (name: string) => void;
}

export function SignaturePad({
  svgPath,
  signatureName,
  teacherName,
  disabled = false,
  onChangePath,
  onChangeName,
}: SignaturePadProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [livePath, setLivePath] = useState(svgPath);

  React.useEffect(() => {
    setLivePath(svgPath);
  }, [svgPath]);

  const toSvgCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
      return {
        x: Math.max(2, Math.min(358, Math.round(pt.x * 10) / 10)),
        y: Math.max(2, Math.min(98, Math.round(pt.y * 10) / 10)),
      };
    }
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((clientX - rect.left) / rect.width) * 3600) / 10;
    const y = Math.round(((clientY - rect.top) / rect.height) * 1000) / 10;
    return {
      x: Math.max(2, Math.min(358, x)),
      y: Math.max(2, Math.min(98, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = toSvgCoords(e.clientX, e.clientY);
    const base = livePath && !livePath.startsWith('TEXT_STAMP:') ? `${livePath} ` : '';
    const next = `${base}M ${x} ${y}`.slice(0, FIELD_LIMITS.signaturePathMax);
    setLivePath(next);
    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawing || disabled) return;
    const { x, y } = toSvgCoords(e.clientX, e.clientY);
    setLivePath((prev) => {
      const next = `${prev} L ${x} ${y}`;
      if (next.length > FIELD_LIMITS.signaturePathMax) return prev;
      return next;
    });
  };

  const finishDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    onChangePath(livePath);
  };

  const handleClear = () => {
    if (disabled) return;
    setLivePath('');
    onChangePath('');
  };

  const handleStampSign = () => {
    if (disabled) return;
    const baseName = (signatureName || teacherName || '서명').trim().slice(0, 20);
    if (!signatureName && teacherName) {
      onChangeName(teacherName);
    }
    const generated = `TEXT_STAMP:${baseName}`;
    setLivePath(generated);
    onChangePath(generated);
  };

  const stampName = livePath.startsWith('TEXT_STAMP:')
    ? livePath.slice('TEXT_STAMP:'.length)
    : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-slate-800 flex items-center gap-2">
          <PenTool className="w-4 h-4 text-slate-600" aria-hidden="true" />
          <span>전자 서명 입력란</span>
        </div>
        {!disabled && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStampSign}
              title="마우스 서명이 어려울 때 확인 성명으로 전자 도장을 찍습니다"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              성명 도장 서명
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              서명 지우기
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <div className="md:col-span-2">
          <div
            className={`relative border rounded-md overflow-hidden ${
              disabled
                ? 'bg-slate-50 border-slate-200'
                : 'bg-white border-slate-300 focus-within:border-blue-700'
            }`}
          >
            <svg
              ref={svgRef}
              viewBox="0 0 360 100"
              role="img"
              aria-label="교원 전자 서명 입력 캔버스"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishDrawing}
              onPointerCancel={finishDrawing}
              className={`w-full aspect-[18/5] block touch-none select-none ${
                disabled ? 'cursor-default' : 'cursor-crosshair'
              }`}
            >
              <line x1="20" y1="78" x2="340" y2="78" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 4" />
              {stampName ? (
                <g>
                  <text x="152" y="56" textAnchor="middle" fill="#0f172a" fontSize="20" fontWeight="600">
                    {stampName}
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
              ) : livePath ? (
                <path
                  d={livePath}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <text x="180" y="54" textAnchor="middle" fill="#94a3b8" fontSize="12">
                  {disabled ? '서명 미입력' : '마우스 또는 터치로 서명하거나 [성명 도장 서명]을 누르세요'}
                </text>
              )}
            </svg>
          </div>
        </div>

        <div className="flex flex-col justify-between bg-slate-50 border border-slate-200 rounded-md p-3.5">
          <div className="space-y-1.5">
            <label htmlFor="signature-name-input" className="block text-xs font-medium text-slate-700">
              서명 확인 성명
            </label>
            <input
              id="signature-name-input"
              type="text"
              value={signatureName}
              disabled={disabled}
              maxLength={FIELD_LIMITS.signatureNameMax}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="예: 홍길동"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <p className="text-xs text-slate-500 mt-2 leading-relaxed">
            본인이 입력한 정량평가 점수와 근거자료가 사실과 다름없음을 확인합니다.
          </p>
        </div>
      </div>
    </div>
  );
}
