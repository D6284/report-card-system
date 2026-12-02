import type { ReportCardData } from './types.ts';

/** A4 portrait, all values in millimetres. Deterministic: no browser measurement needed. */
export const A4 = { w: 210, h: 297 };
export const MARGIN = 7;
export const CONTENT_H = A4.h - 2 * MARGIN - 4; // safety so wrapped text never spills

const MIN_ROW = 4.7, MAX_ROW = 6.4;

export interface LayoutPlan {
  fits: boolean;
  tier: 'normal' | 'compact';
  rowMm: number;
  fontPt: number;
  headerMm: number; titleMm: number; infoMm: number; thMm: number;
  summaryRowMm: number; discRowMm: number; signMm: number; photoW: number; photoH: number;
  tableRows: number;
  warnings: string[];
  /** For multi-page: which rows of the subject table go on this page */
  rowStart?: number;
  rowEnd?: number;
  /** For multi-page: whether this is the first page (full header) or continuation */
  isFirstPage?: boolean;
  /** For multi-page: whether this is the last page (has signature/stamp) */
  isLastPage?: boolean;
}

export interface MultiPageLayout {
  plans: LayoutPlan[];
  fits: boolean;
  totalPages: number;
  warnings: string[];
}

export function countTableRows(d: Pick<ReportCardData, 'groups'>): number {
  return d.groups.filter((g) => g.subjects.length > 0)
    .reduce((n, g) => n + g.subjects.length + 1, 0); // +1 group-results row
}

function buildRowPlan(d: ReportCardData, tier: 'normal' | 'compact', rowMm: number, fontPt: number): LayoutPlan {
  const t = tier === 'normal'
    ? { headerMm: 32, titleMm: 11, infoMm: 30, thMm: 8.5, summaryRowMm: 6.2, discRowMm: 5.2, signBase: 24, photoW: 24, photoH: 30 }
    : { headerMm: 27, titleMm: 9.5, infoMm: 26, thMm: 7.5, summaryRowMm: 5.4, discRowMm: 4.6, signBase: 20, photoW: 20, photoH: 25 };
  const rows = countTableRows(d);
  const warnings: string[] = [];
  if (d.seqLabels.length > 4) {
    warnings.push('More than four assessment components cannot fit the A4 subject table at a readable width.');
  }
  if (d.student.fullName.length > 40) warnings.push('Student name is very long and will be shrunk.');
  const gaps = 3;
  const summaryRows = d.summaryRows.length;
  const fixed = t.headerMm + t.titleMm + t.infoMm + t.thMm + summaryRows * t.summaryRowMm + 2 * t.discRowMm + t.signBase + gaps;
  const avail = CONTENT_H - fixed;
  const slack = avail - rowMm * rows;
  const signMm = t.signBase + Math.min(Math.max(slack, 0), 16);
  return {
    fits: true,
    tier,
    rowMm: +rowMm.toFixed(2),
    fontPt,
    headerMm: t.headerMm,
    titleMm: t.titleMm,
    infoMm: t.infoMm,
    thMm: t.thMm,
    summaryRowMm: t.summaryRowMm,
    discRowMm: t.discRowMm,
    signMm: +signMm.toFixed(2),
    photoW: t.photoW,
    photoH: t.photoH,
    tableRows: rows,
    warnings,
  };
}

export function planLayout(d: ReportCardData): LayoutPlan {
  const rows = countTableRows(d);
  const warnings: string[] = [];
  if (d.seqLabels.length > 4) {
    warnings.push('More than four assessment components cannot fit the A4 subject table at a readable width.');
  }
  const tiers = {
    normal:  { headerMm: 32, titleMm: 11, infoMm: 30, thMm: 8.5, summaryRowMm: 6.2, discRowMm: 5.2, signBase: 24, photoW: 24, photoH: 30 },
    compact: { headerMm: 27, titleMm: 9.5, infoMm: 26, thMm: 7.5, summaryRowMm: 5.4, discRowMm: 4.6, signBase: 20, photoW: 20, photoH: 25 },
  } as const;

  const gaps = 3;
  for (const tier of ['normal', 'compact'] as const) {
    const t = tiers[tier];
    const summaryRows = d.summaryRows.length;
    const fixed = t.headerMm + t.titleMm + t.infoMm + t.thMm + summaryRows * t.summaryRowMm + 2 * t.discRowMm + t.signBase + gaps;
    const avail = CONTENT_H - fixed;
    const per = avail / Math.max(rows, 1);
    if (per >= MIN_ROW && d.seqLabels.length <= 4) {
      const rowMm = Math.min(per, MAX_ROW);
      return buildRowPlan(d, tier, rowMm, rowMm >= 5.8 ? 8 : rowMm >= 5.2 ? 7.5 : 7);
    }
  }
  if (d.seqLabels.length <= 4) warnings.push(`Cannot fit ${rows} table rows on one A4 page at readable size (min row ${MIN_ROW}mm). Reduce subjects or split the programme.`);
  const t = tiers.compact;
  return { fits: false, tier: 'compact', rowMm: MIN_ROW, fontPt: 7, ...pick(t), signMm: t.signBase, tableRows: rows, warnings };
}

/** Plan layout across multiple pages when content doesn't fit on one page */
export function planMultiPageLayout(d: ReportCardData): MultiPageLayout {
  const singlePlan = planLayout(d);
  if (singlePlan.fits) {
    return { plans: [{ ...singlePlan, isFirstPage: true, isLastPage: true, rowStart: 0, rowEnd: singlePlan.tableRows }], fits: true, totalPages: 1, warnings: singlePlan.warnings };
  }

  // Content doesn't fit - need to split across pages
  const warnings = [...singlePlan.warnings];
  const rows = singlePlan.tableRows;
  const tiers = {
    normal:  { headerMm: 32, titleMm: 11, infoMm: 30, thMm: 8.5, summaryRowMm: 6.2, discRowMm: 5.2, signBase: 24, photoW: 24, photoH: 30 },
    compact: { headerMm: 27, titleMm: 9.5, infoMm: 26, thMm: 7.5, summaryRowMm: 5.4, discRowMm: 4.6, signBase: 20, photoW: 20, photoH: 25 },
  } as const;

  // Use compact tier for multi-page to maximize rows per page
  const t = tiers.compact;
  const gaps = 3;
  const summaryRows = d.summaryRows.length;

  // First page has full header, last page has signature
  const firstPageFixed = t.headerMm + t.titleMm + t.infoMm + t.thMm + gaps;
  const lastPageFixed = summaryRows * t.summaryRowMm + 2 * t.discRowMm + t.signBase + gaps;
  const middlePageFixed = t.thMm + gaps; // just table header on continuation pages

  const firstPageAvail = CONTENT_H - firstPageFixed;
  const lastPageAvail = CONTENT_H - lastPageFixed;
  const middlePageAvail = CONTENT_H - middlePageFixed;

  const rowMm = MIN_ROW; // Use minimum row height for multi-page
  const firstPageRows = Math.floor(firstPageAvail / rowMm);
  const lastPageRows = Math.floor(lastPageAvail / rowMm);
  const middlePageRows = Math.floor(middlePageAvail / rowMm);

  // Distribute rows across pages
  const plans: LayoutPlan[] = [];
  let rowStart = 0;
  let pageNum = 1;

  // First page
  const firstPageRowEnd = Math.min(rowStart + firstPageRows, rows);
  plans.push({
    ...buildRowPlan(d, 'compact', rowMm, 7),
    rowStart,
    rowEnd: firstPageRowEnd,
    isFirstPage: true,
    isLastPage: firstPageRowEnd >= rows,
    headerMm: t.headerMm,
    titleMm: t.titleMm,
    infoMm: t.infoMm,
    thMm: t.thMm,
  });
  rowStart = firstPageRowEnd;
  pageNum++;

  // Middle pages (if needed)
  while (rowStart < rows) {
    const remaining = rows - rowStart;
    const isLast = remaining <= lastPageRows;
    const pageAvail = isLast ? lastPageAvail : middlePageAvail;
    const pageRows = Math.min(isLast ? lastPageRows : middlePageRows, remaining);
    const rowEnd = rowStart + pageRows;

    plans.push({
      ...buildRowPlan(d, 'compact', rowMm, 7),
      rowStart,
      rowEnd,
      isFirstPage: false,
      isLastPage: isLast,
      headerMm: 0, // No full header on continuation pages
      titleMm: 0,
      infoMm: 0,
      thMm: t.thMm, // Just table header
    });

    rowStart = rowEnd;
    pageNum++;
  }

  warnings.push(`Report split across ${plans.length} pages due to high subject count.`);
  return { plans, fits: false, totalPages: plans.length, warnings };
}

function pick(t: { headerMm: number; titleMm: number; infoMm: number; thMm: number; summaryRowMm: number; discRowMm: number; photoW: number; photoH: number }) {
  const { headerMm, titleMm, infoMm, thMm, summaryRowMm, discRowMm, photoW, photoH } = t;
  return { headerMm, titleMm, infoMm, thMm, summaryRowMm, discRowMm, photoW, photoH };
}
