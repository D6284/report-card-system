import type { ReportCardData, SubjectLine, GroupBlock } from './types.ts';
import { planLayout, planMultiPageLayout, A4, MARGIN, type LayoutPlan, type MultiPageLayout } from './layout.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const PLACEHOLDER_PHOTO =
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300"><rect width="240" height="300" fill="#eceff3"/><circle cx="120" cy="110" r="46" fill="#b9c1cc"/><path d="M30 300c0-62 40-100 90-100s90 38 90 100z" fill="#b9c1cc"/></svg>');

const FIT_PAGE_CONTENT = `<script>
for (const page of document.querySelectorAll('.page')) {
  const content = page.querySelector('.page-content');
  if (!content) continue;
  const pageStyle = getComputedStyle(page);
  const availableHeight = page.clientHeight - parseFloat(pageStyle.paddingTop) - parseFloat(pageStyle.paddingBottom);
  const scale = Math.min(1, Math.max(0, availableHeight - 2) / Math.max(content.scrollHeight, 1));
  content.dataset.fitScale = String(scale);
  if (scale < 1) content.style.transform = 'scaleY(' + scale + ')';
}
</script>`;

export const CSS = (fontPt: number) => `
@page { size: A4 portrait; margin: 0 }
* { box-sizing: border-box; }
html, body { margin:0; padding:0; background:#fff; color-scheme:light; }
body { font-family: Arial, "Liberation Sans", "Open Sans", sans-serif; color:#172033; font-size:${fontPt}pt; }
.page { width:${A4.w}mm; height:${A4.h - 1}mm; padding:${MARGIN}mm; overflow:hidden; page-break-after:always; position:relative; background:#fff; color:#172033; }
.page:last-child { page-break-after:auto; }
.page-content { display:flow-root; width:100%; transform-origin:top center; }
table { border-collapse:collapse; table-layout:fixed; width:100%; }
td, th { border:0.25mm solid #526071; padding:0.35mm 0.8mm; overflow:hidden; white-space:nowrap; text-overflow:clip; vertical-align:middle; }
.nb td { border:0; }
.box { border:0.3mm solid #222; text-align:center; font-weight:bold; font-size:7.6pt; line-height:1.25; }
.c { text-align:center; } .b { font-weight:bold; } .l { text-align:left; }
.grp td { background:#e9eef5; font-weight:bold; color:#172b4d; }
.subj td { text-align:center; } .subj td.n { text-align:left; padding-left:1.2mm; }
.assessment { font-size:6.5pt; line-height:1.05; }
.competence { font-size:6pt; line-height:1.05; white-space:normal; }
.summary { font-size:7.2pt; line-height:1.1; }
.th th { background:#e8edf4; font-weight:bold; font-size:7.5pt; }
.sig { font-weight:bold; font-size:8.5pt; }
.stamp { border:0.35mm dashed #555; text-align:center; color:#888; font-size:6.5pt; }
`;

function subjectRow(s: SubjectLine, rowMm: number): string {
  const assessments = s.assessments.map((assessment) => `<td class="assessment" title="${esc(assessment.label)} average ${esc(assessment.ave)}, weighted total ${esc(assessment.total)}">${esc(assessment.ave)}<br/><span>Total ${esc(assessment.total)}</span></td>`).join('');
  return `<tr class="subj" style="height:${rowMm}mm"><td class="n">${esc(s.name)}</td><td>${esc(s.coef)}</td>${assessments}
<td>${esc(s.term.ave)}</td><td>${esc(s.term.total)}</td><td>${esc(s.term.pos)}</td><td>${esc(s.grade)}</td><td class="competence">${esc(s.competenceRemark)}</td><td class="n">${esc(s.teacher)}</td></tr>`;
}

/** Flatten all subject rows from groups with their group headers for pagination */
function flattenSubjectRows(d: ReportCardData): ({ type: 'subject'; data: SubjectLine } | { type: 'group'; name: string; total: string; ave: string; pos: string })[] {
  const rows: ({ type: 'subject'; data: SubjectLine } | { type: 'group'; name: string; total: string; ave: string; pos: string })[] = [];
  for (const g of d.groups.filter((g) => g.subjects.length > 0)) {
    for (const s of g.subjects) {
      rows.push({ type: 'subject', data: s });
    }
    rows.push({ type: 'group', name: g.name, total: g.groupTotal, ave: g.groupAve, pos: g.groupPos });
  }
  return rows;
}

/** Get the subset of rows for a specific page */
function getPageRows(d: ReportCardData, rowStart: number, rowEnd: number, rowMm: number): string {
  const allRows = flattenSubjectRows(d);
  const pageRows = allRows.slice(rowStart, rowEnd);
  const assessmentCount = d.seqLabels.length;
  const columnCount = assessmentCount + 8;
  return pageRows.map((row) => {
    if (row.type === 'subject') {
      return subjectRow(row.data, rowMm);
    } else {
      return `<tr class="grp" style="height:${rowMm}mm"><td colspan="${columnCount}"><strong>${esc(row.name)}</strong> &nbsp; Weighted total: ${esc(row.total)} &nbsp; Average: ${esc(row.ave)} &nbsp; Position: ${esc(row.pos)}</td></tr>`;
    }
  }).join('');
}

function decisionText(d: ReportCardData): string {
  if (d.stampSpace !== 'print' || !d.decision) return '';
  if (d.decision === 'passed') {
    return d.provisional
      ? `<div style="font-size:11pt;font-weight:bold;color:#166534;padding-top:1.5mm">PASSED</div><div style="font-size:6.5pt;font-weight:bold;color:#166534">(PROVISIONAL)</div>`
      : `<div style="font-size:12pt;font-weight:bold;color:#166534;padding-top:2mm">PASSED</div>`;
  }
  if (d.decision === 'failed') {
    return d.provisional
      ? `<div style="font-size:11pt;font-weight:bold;color:#991b1b;padding-top:1.5mm">FAILED</div><div style="font-size:6.5pt;font-weight:bold;color:#991b1b">(PROVISIONAL)</div>`
      : `<div style="font-size:12pt;font-weight:bold;color:#991b1b;padding-top:2mm">FAILED</div>`;
  }
  if (d.decision === 'conditional') {
    return `<div style="font-size:11pt;font-weight:bold;color:#854d0e;padding-top:2mm">CONDITIONAL</div>`;
  }
  return `<div style="font-size:10pt;font-weight:bold;color:#475569;padding-top:2mm">UNDER REVIEW</div>`;
}

function renderPage(d: ReportCardData, plan: LayoutPlan): string {
  const s = d.student;
  const nameStyle = s.fullName.length > 24 ? 'font-size:7.4pt;white-space:normal;line-height:1.1' : '';
  const photo = s.photoSrc ?? PLACEHOLDER_PHOTO;
  const logo = d.school.logoSrc
    ? `<img src="${d.school.logoSrc}" style="width:18mm;height:18mm;object-fit:contain"/>`
    : `<div style="width:18mm;height:18mm;border:0.3mm solid #999;border-radius:50%;margin:auto"></div>`;
  const lines = (a: string[]) => a.map((l) => (l === '---' ? '<div style="font-weight:normal;line-height:0.8">------------</div>' : `<div>${esc(l)}</div>`)).join('');

  const assessmentCount = d.seqLabels.length;
  const columnCount = assessmentCount + 8;
  const assessmentWidth = assessmentCount ? 24 / assessmentCount : 0;
  const widths = [assessmentCount ? 17 : 41, 5, ...Array(assessmentCount).fill(assessmentWidth), 8, 9, 5, 4, 18, 10];
  const columns = widths.map((width) => `<col style="width:${width}%"/>`).join('');
  const assessmentHeader = assessmentCount
    ? d.seqLabels.map((label) => `<th>${esc(label)}</th>`).join('') : '';
  const assessmentSubheaders = d.seqLabels.map(() => '<th title="Average normalized to 20; total is the coefficient-weighted mark">Ave./20 + total</th>').join('');
  const dsc = d.discipline;
  const summary = d.summaryRows.map((row) => {
    return `<tr style="height:${plan.summaryRowMm}mm"><td colspan="${columnCount}" style="padding:0"><table class="nb summary" style="height:${plan.summaryRowMm}mm"><tr class="b">${row.map((c) => `<td class="l" style="width:${100 / row.length}%;white-space:normal">${esc(c.label)} ${esc(c.value)}</td>`).join('')}</tr></table></td></tr>`;
  }).join('');

  // For multi-page: render only the rows assigned to this page
  const tableRows = plan.rowStart !== undefined && plan.rowEnd !== undefined
    ? getPageRows(d, plan.rowStart, plan.rowEnd, plan.rowMm)
    : d.groups.map((g) => {
        if (g.subjects.length === 0) return '';
        return g.subjects.map((subj) => subjectRow(subj, plan.rowMm)).join('') +
          `<tr class="grp" style="height:${plan.rowMm}mm"><td colspan="${columnCount}"><strong>${esc(g.name)}</strong> &nbsp; Weighted total: ${esc(g.groupTotal)} &nbsp; Average: ${esc(g.groupAve)} &nbsp; Position: ${esc(g.groupPos)}</td></tr>`;
      }).join('');

  // Build header - only on first page
  let headerHtml = '';
  if (plan.isFirstPage !== false) {
    headerHtml = `<table class="nb" style="height:${plan.headerMm}mm"><tr>
  <td style="width:63mm;padding:0"><div class="box" style="height:${plan.headerMm - 2}mm;padding-top:2mm">${lines(d.school.leftLines)}</div></td>
  <td class="c" style="width:68mm;vertical-align:middle;padding:0 1mm">${logo}<div style="font-size:8pt;font-weight:bold;line-height:1.05;margin-top:0.5mm;white-space:normal">${esc(d.school.name)}</div><div style="font-size:6pt;font-weight:bold;margin-top:0.3mm;white-space:normal">${esc(d.school.motto ?? '')}</div></td>
  <td style="width:63mm;padding:0"><div class="box" style="height:${plan.headerMm - 2}mm;padding-top:2mm">${lines(d.school.rightLines)}</div></td></tr></table>
<div class="c b" style="height:${plan.titleMm}mm;font-size:9.5pt;line-height:1.35;padding-top:1mm">${esc(d.title)}<br/>ACADEMIC YEAR ${esc(d.academicYear)}${d.provisional ? ' &mdash; PROVISIONAL' : ''}</div>
<table class="nb" style="height:${plan.infoMm}mm;font-size:8.3pt"><tr>
  <td style="width:${194 - plan.photoW - 3}mm;vertical-align:top;padding:0">
    <table class="nb" style="height:${plan.infoMm}mm"><tr style="height:33%"><td class="b" style="width:50%">Student: <span style="font-weight:normal;${nameStyle}">${esc(s.fullName)}</span></td><td class="b" style="width:25%">Admission no.: <span style="font-weight:normal">${esc(s.admissionNo)}</span></td><td class="b">Class: <span style="font-weight:normal">${esc(s.className)}</span></td></tr>
    <tr style="height:34%"><td class="b">Date of birth: <span style="font-weight:normal">${esc(s.dob)}</span></td><td class="b">Gender: <span style="font-weight:normal">${esc(s.gender)}</span></td><td class="b">Place of birth: <span style="font-weight:normal">${esc(s.pob)}</span></td></tr>
    <tr style="height:33%"><td class="b">Class master: <span style="font-weight:normal">${esc(s.classMaster)}</span></td><td class="b">Class roll: <span style="font-weight:normal">${esc(s.rollNo)}</span></td><td class="b">Guardian tel.: <span style="font-weight:normal">${esc(s.tel)}</span></td></tr></table></td>
  <td style="width:3mm;padding:0"></td>
  <td style="width:${plan.photoW}mm;padding:0;vertical-align:top"><img src="${photo}" style="display:block;width:${plan.photoW}mm;height:${plan.photoH}mm;border:0.3mm solid #222" alt="photo"/></td></tr></table>`;
  }

  // Build signature/footer - only on last page
  let footerHtml = '';
  if (plan.isLastPage !== false) {
    footerHtml = `<table class="nb" style="height:${plan.signMm}mm;margin-top:1.5mm"><tr>
  <td class="sig c" style="width:62mm;vertical-align:top;padding-top:1mm">CLASS PARENT SIGNATURE</td>
  <td style="width:70mm;padding:0 3mm"><div class="stamp" style="height:${plan.signMm - 2}mm"><div style="padding-top:1mm">PASS / FAIL &mdash; STAMP HERE</div>${decisionText(d)}</div></td>
  <td class="sig c" style="width:62mm;vertical-align:top;padding-top:1mm;position:relative">
    PRINCIPAL
    <div style="margin-top:1mm;height:${Math.max(8, plan.signMm - 11)}mm;position:relative">
      <div style="border-top:0.3mm solid #222;width:100%;margin-bottom:2mm"></div>
      <div style="font-size:7.5pt;font-weight:bold;line-height:1.2">L.N DESMOND NEGEK</div>
      ${d.signatureSrc ? `<img src="${d.signatureSrc}" style="height:${Math.min(plan.signMm - 15, 6)}mm;max-width:100%;object-fit:contain;position:absolute;bottom:0;left:0"/>` : ''}
    </div>
    ${d.discipline.principalRemark ? `<div style="font-weight:normal;font-size:6.5pt;line-height:1.1;padding:0 1mm;margin-top:1mm">${esc(d.discipline.principalRemark)}</div>` : ''}
    ${d.stampSrc ? `<img src="${d.stampSrc}" style="height:16mm;position:absolute;bottom:2mm;right:2mm;opacity:.85"/>` : ''}
  </td></tr></table>`;
  }

  // Continuation pages have minimal header (just table header)
  const continuationHeader = plan.isFirstPage === false && plan.headerMm === 0
    ? `<table style="margin-top:1mm"><colgroup>${columns}</colgroup>
<tr class="th" style="height:${plan.thMm / 2}mm"><th rowspan="2" class="l">Subject</th><th rowspan="2">Coef.</th>${assessmentHeader}<th colspan="3">${esc(d.termLabel)}</th><th rowspan="2">Grade</th><th rowspan="2">Competence remark</th><th rowspan="2" class="l">Teacher</th></tr>
<tr class="th" style="height:${plan.thMm / 2}mm">${assessmentSubheaders}<th>Ave. /20</th><th>Weighted total</th><th>Pos.</th></tr>`
    : `<table style="margin-top:1mm"><colgroup>${columns}</colgroup>
<tr class="th" style="height:${plan.thMm / 2}mm"><th rowspan="2" class="l">Subject</th><th rowspan="2">Coef.</th>${assessmentHeader}<th colspan="3">${esc(d.termLabel)}</th><th rowspan="2">Grade</th><th rowspan="2">Competence remark</th><th rowspan="2" class="l">Teacher</th></tr>
<tr class="th" style="height:${plan.thMm / 2}mm">${assessmentSubheaders}<th>Ave. /20</th><th>Weighted total</th><th>Pos.</th></tr>`;

  const disciplineRows = plan.isLastPage !== false ? `
<tr style="height:${plan.discRowMm}mm"><td colspan="${columnCount}" class="c b">ATTENDANCE &amp; DISCIPLINE</td></tr>
<tr style="height:${plan.discRowMm + 0.6}mm" class="b"><td colspan="${Math.max(1, Math.floor(columnCount / 4))}">Absences: ${esc(dsc.abs)}</td><td colspan="${Math.max(1, Math.floor(columnCount / 4))}">Suspensions: ${esc(dsc.suspensions)}</td><td colspan="${Math.max(1, Math.floor(columnCount / 4))}">Warnings: ${esc(dsc.warning)}</td><td colspan="${columnCount - 3 * Math.max(1, Math.floor(columnCount / 4))}">Remark: ${esc(dsc.remark)} ${dsc.punishments ? ` Punishments: ${esc(dsc.punishments)}` : ''}</td></tr>
` : '';

  const summaryRows = plan.isLastPage !== false ? summary : '';

  return `<div class="page" data-student="${esc(s.id)}"${plan.isFirstPage === false ? ' data-continuation="true"' : ''}>
<div class="page-content">
${headerHtml}
${continuationHeader}
${tableRows}
${summaryRows}
${disciplineRows}
</table>
${footerHtml}
</div>
</div>`;
}

/** Render report cards with multi-page support when content overflows A4 */
export function renderDocument(cards: ReportCardData[]): { html: string; plans: LayoutPlan[]; blocked: { studentId: string; warnings: string[] }[] } {
  const allPlans: LayoutPlan[] = [];
  const allPages: string[] = [];
  const blocked: { studentId: string; warnings: string[] }[] = [];

  for (const card of cards) {
    const multiPlan = planMultiPageLayout(card);
    const cardPlans = multiPlan.plans;
    allPlans.push(...cardPlans);

    // Track warnings for this student
    if (!multiPlan.fits) {
      blocked.push({ studentId: card.student.id, warnings: multiPlan.warnings });
    }

    // Render each page for this student
    for (const plan of cardPlans) {
      const pageHtml = renderPage(card, plan);
      allPages.push(pageHtml);
    }
  }

  const fontPt = Math.min(...allPlans.map((p) => p.fontPt), 8);
  const body = allPages.join('\n');
  return { html: `<!doctype html><html><head><meta charset="utf-8"><title>Report cards</title><style>${CSS(fontPt)}</style></head><body>${body}${FIT_PAGE_CONTENT}</body></html>`, plans: allPlans, blocked };
}