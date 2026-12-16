import ExcelJS from 'exceljs';
import {
  STATUS_LABELS,
  type RubricCategory,
  type RubricItem,
  type TeacherEvaluation,
} from '../types/evaluation';

const FORBIDDEN_SHEET_CHARS = /[\\/?*[\]:]/g;

export function sanitizeExcelSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned = rawName
    .replace(FORBIDDEN_SHEET_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let base = cleaned || '사용자';
  if (base === '전체 요약') {
    base = '사용자_전체요약';
  }

  let candidate = base.slice(0, 31);
  if (!usedNames.has(candidate)) {
    usedNames.add(candidate);
    return candidate;
  }

  let counter = 2;
  while (counter < 1000) {
    const suffix = ` (${counter})`;
    const maxBaseLen = Math.max(1, 31 - suffix.length);
    candidate = `${base.slice(0, maxBaseLen)}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    counter += 1;
  }

  const fallback = `사용자_${Date.now()}`.slice(0, 31);
  usedNames.add(fallback);
  return fallback;
}

export function renderSignaturePngBase64(svgPath: string): string | null {
  const trimmed = (svgPath || '').trim();
  if (!trimmed || typeof document === 'undefined') return null;

  try {
    const width = 360;
    const height = 100;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // White background + subtle inner border
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

    // Dashed signature guide baseline matching SignaturePad
    ctx.save();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(20, 78);
    ctx.lineTo(340, 78);
    ctx.stroke();
    ctx.restore();

    if (trimmed.startsWith('TEXT_STAMP:')) {
      const stampName = trimmed.slice('TEXT_STAMP:'.length).trim() || '서명';
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 20px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(stampName, 152, 56);

      // Red seal box
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(222, 30, 38, 38, 6);
      } else {
        ctx.rect(222, 30, 38, 38);
      }
      ctx.stroke();

      ctx.fillStyle = '#b91c1c';
      ctx.font = '700 15px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('인', 241, 54);
    } else if (typeof Path2D !== 'undefined') {
      const path2d = new Path2D(trimmed);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path2d);
    } else {
      return null;
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E293B' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEFF6FF' },
};

function estimateWrappedLines(text: string, approxCharsPerLine: number): number {
  if (!text) return 1;
  return text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / approxCharsPerLine)), 0);
}

function formatTimestampLabel(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatFileStamp(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}${mm}${dd}_${hh}${min}`;
}

export async function exportEvaluationsToExcel(params: {
  evaluations: TeacherEvaluation[];
  categories: RubricCategory[];
  items: RubricItem[];
  includeDemo: boolean;
}): Promise<{ fileName: string; exportedCount: number }> {
  const targetEvals = (
    params.includeDemo
      ? params.evaluations
      : params.evaluations.filter((e) => !e.isDemo)
  ).slice();

  if (targetEvals.length === 0) {
    throw new Error('엑셀로 저장할 평가 입력 내역이 없습니다.');
  }

  targetEvals.sort((a, b) => {
    const rankA = a.reviewerRank > 0 ? a.reviewerRank : Number.MAX_SAFE_INTEGER;
    const rankB = b.reviewerRank > 0 ? b.reviewerRank : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.teacherName.localeCompare(b.teacherName, 'ko');
  });

  const sortedCategories = [...params.categories].sort((a, b) => a.order - b.order);
  const categoryOrderMap = new Map(sortedCategories.map((c, idx) => [c.id, idx]));
  const categoryTitleMap = new Map(sortedCategories.map((c) => [c.id, c.title]));
  const sortedItems = [...params.items].sort((a, b) => {
    const catDiff =
      (categoryOrderMap.get(a.categoryId) ?? Number.MAX_SAFE_INTEGER) -
      (categoryOrderMap.get(b.categoryId) ?? Number.MAX_SAFE_INTEGER);
    if (catDiff !== 0) return catDiff;
    return a.order - b.order;
  });
  const knownItemIds = new Set(sortedItems.map((it) => it.id));

  const now = new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '교원 정량평가 입력기';
  workbook.created = now;

  // --- Sheet 1: Summary ---
  const summarySheet = workbook.addWorksheet('전체 요약', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  summarySheet.columns = [
    { key: 'seq', width: 8 },
    { key: 'teacherName', width: 22 },
    { key: 'evaluationDate', width: 14 },
    { key: 'status', width: 16 },
    { key: 'totalScore', width: 12 },
    { key: 'maxScore', width: 12 },
    { key: 'rank', width: 12 },
    { key: 'signatureName', width: 16 },
    { key: 'hasSignature', width: 16 },
    { key: 'reviewerComment', width: 34 },
    { key: 'kind', width: 12 },
  ];

  summarySheet.mergeCells('A1:K1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = '성과급 정량평가 입력 현황 요약';
  titleCell.font = { name: 'Malgun Gothic', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  summarySheet.getRow(1).height = 28;

  summarySheet.mergeCells('A2:K2');
  const metaCell = summarySheet.getCell('A2');
  metaCell.value = `내보낸 일시: ${formatTimestampLabel(now)}  |  저장 대상: ${targetEvals.length}건 (사용자별 상세 내역 및 서명은 하단 각 시트 참조)`;
  metaCell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF475569' } };
  summarySheet.getRow(2).height = 20;

  summarySheet.getRow(3).height = 8;

  const summaryHeaderRow = summarySheet.getRow(4);
  summaryHeaderRow.values = [
    '순번',
    '성명',
    '작성일',
    '진행 상태',
    '총점',
    '만점',
    '산정 순위',
    '서명 확인 성명',
    '서명 입력 방식',
    '검토 의견',
    '구분',
  ];
  summaryHeaderRow.height = 24;
  summaryHeaderRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  });

  targetEvals.forEach((ev, idx) => {
    const sigMode = ev.signatureSvgPath.startsWith('TEXT_STAMP:')
      ? '성명 도장 서명'
      : ev.signatureSvgPath.trim()
        ? '직접 서명'
        : '미입력';

    const row = summarySheet.addRow([
      idx + 1,
      ev.teacherName,
      ev.evaluationDate,
      STATUS_LABELS[ev.status],
      ev.totalScore,
      ev.maxPossibleScore,
      ev.reviewerRank > 0 ? `${ev.reviewerRank}위` : '미산정',
      ev.signatureName || '미입력',
      sigMode,
      ev.reviewerComment || '—',
      ev.isDemo ? '모형 데이터' : '실제 제출',
    ]);

    const commentLines = estimateWrappedLines(ev.reviewerComment || '—', 28);
    row.height = Math.max(22, commentLines * 15 + 6);

    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (colNumber === 1 || colNumber === 3 || colNumber === 4 || colNumber === 7 || colNumber === 9 || colNumber === 11) {
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      } else if (colNumber === 5 || colNumber === 6) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  // --- Per-User Individual Sheets ---
  const usedSheetNames = new Set<string>(['전체 요약']);

  for (const ev of targetEvals) {
    const sheetName = sanitizeExcelSheetName(ev.teacherName, usedSheetNames);
    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 6 }],
    });

    sheet.columns = [
      { key: 'category', width: 22 },
      { key: 'title', width: 32 },
      { key: 'criteria', width: 30 },
      { key: 'options', width: 16 },
      { key: 'score', width: 12 },
      { key: 'maxScore', width: 10 },
      { key: 'evidence', width: 42 },
    ];

    sheet.mergeCells('A1:G1');
    const userTitle = sheet.getCell('A1');
    userTitle.value = `${ev.teacherName} — 교원 정량평가 개인별 입력 내역`;
    userTitle.font = { name: 'Malgun Gothic', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    userTitle.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 26;

    const infoRows: Array<[string, string, string, string, string, string, string]> = [
      [
        '작성자 성명',
        ev.teacherName,
        '작성일',
        ev.evaluationDate,
        '진행 상태',
        STATUS_LABELS[ev.status],
        ev.isDemo ? '모형 데이터' : '실제 제출',
      ],
      [
        '총점 / 만점',
        `${ev.totalScore}점 / ${ev.maxPossibleScore}점`,
        '산정 순위',
        ev.reviewerRank > 0 ? `${ev.reviewerRank}위` : '미산정',
        '서명 확인 성명',
        ev.signatureName || '미입력',
        '',
      ],
    ];

    infoRows.forEach((vals, rIdx) => {
      const row = sheet.getRow(2 + rIdx);
      row.values = vals;
      row.height = 22;
      row.eachCell((cell, colNumber) => {
        cell.border = THIN_BORDER;
        const isLabel = colNumber === 1 || colNumber === 3 || colNumber === 5;
        if (isLabel) {
          cell.fill = SUBHEADER_FILL;
          cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF334155' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else {
          cell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF0F172A' } };
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
      });
    });

    // Row 4: Reviewer Comment
    const commentRow = sheet.getRow(4);
    commentRow.getCell(1).value = '검토 의견';
    commentRow.getCell(1).fill = SUBHEADER_FILL;
    commentRow.getCell(1).font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF334155' } };
    commentRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.mergeCells('B4:G4');
    commentRow.getCell(2).value = ev.reviewerComment || '—';
    commentRow.getCell(2).font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF0F172A' } };
    commentRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    for (let col = 1; col <= 7; col += 1) {
      commentRow.getCell(col).border = THIN_BORDER;
    }
    commentRow.height = Math.max(22, estimateWrappedLines(ev.reviewerComment || '—', 70) * 15 + 6);

    sheet.getRow(5).height = 10;

    // Row 6: Table Header
    const tableHeader = sheet.getRow(6);
    tableHeader.values = [
      '평가 영역(항목)',
      '문항명',
      '배점 기준 안내',
      '선택 가능 배점',
      '선택 점수',
      '만점',
      '입력 근거자료',
    ];
    tableHeader.height = 24;
    tableHeader.eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });

    for (const item of sortedItems) {
      const resp = ev.responses[item.id];
      const hasScore = resp && typeof resp.score === 'number' && resp.score >= 0;
      const evidenceText = resp?.evidence?.trim() || '—';
      const catTitle = categoryTitleMap.get(item.categoryId) ?? '기타 항목';

      const row = sheet.addRow([
        catTitle,
        item.title,
        item.criteria || '—',
        item.scoreOptions.join(', '),
        hasScore ? resp.score : '미선택',
        item.maxScore,
        evidenceText,
      ]);

      const maxLines = Math.max(
        estimateWrappedLines(catTitle, 18),
        estimateWrappedLines(item.title, 26),
        estimateWrappedLines(item.criteria || '—', 24),
        estimateWrappedLines(evidenceText, 34)
      );
      row.height = Math.max(22, maxLines * 15 + 8);

      row.eachCell((cell, colNumber) => {
        cell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF0F172A' } };
        cell.border = THIN_BORDER;
        if (colNumber === 4) {
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        } else if (colNumber === 5 || colNumber === 6) {
          cell.alignment = { vertical: 'middle', horizontal: hasScore || colNumber === 6 ? 'right' : 'center' };
          if (colNumber === 5 && hasScore) {
            cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF1E40AF' } };
          }
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        }
      });
    }

    // Include any orphaned response keys if rubric was edited after teacher saved
    const orphanedEntries = Object.entries(ev.responses).filter(([itemId]) => !knownItemIds.has(itemId));
    for (const [itemId, resp] of orphanedEntries) {
      const hasScore = typeof resp.score === 'number' && resp.score >= 0;
      const evidenceText = resp.evidence?.trim() || '—';
      const row = sheet.addRow([
        '[변경·삭제된 문항]',
        itemId,
        '—',
        '—',
        hasScore ? resp.score : '미선택',
        '—',
        evidenceText,
      ]);
      row.height = Math.max(22, estimateWrappedLines(evidenceText, 34) * 15 + 8);
      row.eachCell((cell, colNumber) => {
        cell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF475569' } };
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 5 ? 'right' : 'left',
          wrapText: true,
        };
      });
    }

    // Total Row
    const totalRow = sheet.addRow([
      '합계',
      '',
      '',
      '',
      ev.totalScore,
      ev.maxPossibleScore,
      '',
    ]);
    totalRow.height = 24;
    sheet.mergeCells(`A${totalRow.number}:D${totalRow.number}`);
    totalRow.eachCell((cell, colNumber) => {
      cell.fill = TOTAL_FILL;
      cell.border = THIN_BORDER;
      cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 5 || colNumber === 6 ? 'right' : 'center',
      };
    });

    // Spacer + Signature Verification Block
    const spacerRow = sheet.addRow([]);
    spacerRow.height = 12;

    const sigMode = ev.signatureSvgPath.startsWith('TEXT_STAMP:')
      ? '성명 도장 서명'
      : ev.signatureSvgPath.trim()
        ? '직접 서명'
        : '미입력';

    const sigInfoRow = sheet.addRow([
      '서명 확인 성명',
      ev.signatureName || '미입력',
      '서명 방식',
      sigMode,
      '작성일',
      ev.evaluationDate,
      '',
    ]);
    sigInfoRow.height = 22;
    sigInfoRow.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      const isLabel = colNumber === 1 || colNumber === 3 || colNumber === 5;
      if (isLabel) {
        cell.fill = SUBHEADER_FILL;
        cell.font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF334155' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });

    const sigImgRow = sheet.addRow(['전자 서명', '', '', '', '', '', '']);
    sigImgRow.height = 84;
    sheet.mergeCells(`B${sigImgRow.number}:D${sigImgRow.number}`);
    sheet.mergeCells(`E${sigImgRow.number}:G${sigImgRow.number}`);

    sigImgRow.getCell(1).fill = SUBHEADER_FILL;
    sigImgRow.getCell(1).font = { name: 'Malgun Gothic', size: 10, bold: true, color: { argb: 'FF334155' } };
    sigImgRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

    for (let col = 1; col <= 7; col += 1) {
      sigImgRow.getCell(col).border = THIN_BORDER;
    }

    const sigPngDataUrl = renderSignaturePngBase64(ev.signatureSvgPath);
    if (sigPngDataUrl) {
      const imageId = workbook.addImage({
        base64: sigPngDataUrl,
        extension: 'png',
      });
      sheet.addImage(imageId, {
        tl: { col: 1.08, row: sigImgRow.number - 0.92 },
        ext: { width: 252, height: 70 },
      });
      sigImgRow.getCell(5).value = '본인의 전자 서명 이미지가 좌측 서명란에 저장되었습니다.';
      sigImgRow.getCell(5).font = { name: 'Malgun Gothic', size: 9, color: { argb: 'FF475569' } };
      sigImgRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    } else {
      sigImgRow.getCell(2).value = '서명 미입력';
      sigImgRow.getCell(2).font = { name: 'Malgun Gothic', size: 10, color: { argb: 'FF94A3B8' } };
      sigImgRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = `교원정량평가_백업_${formatFileStamp(now)}.xlsx`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return {
    fileName,
    exportedCount: targetEvals.length,
  };
}
