import { NextResponse } from 'next/server';
import { fetchStudentExportRows } from '@/lib/students/export-data';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const format = (params.get('format') ?? 'csv').toLowerCase();
  const rows = await fetchStudentExportRows(params);

  const dateStr = new Date().toISOString().slice(0, 10);
  const baseName = `students-${dateStr}`;

  if (format === 'csv') {
    return csvResponse(rows, baseName);
  }
  if (format === 'xlsx') {
    return xlsxResponse(rows, baseName);
  }
  if (format === 'pdf') {
    return pdfResponse(rows, baseName);
  }
  return NextResponse.json({ error: 'Invalid format. Use csv, xlsx, or pdf.' }, { status: 400 });
}

function csvCell(value: unknown) {
  const text = value == null ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function csvResponse(rows: any[], baseName: string) {
  const header = ['Student ID', 'Full Name', 'Gender', 'Class', 'Date of Birth', 'Guardian Name', 'Guardian Phone', 'Registered', 'Status', 'Enrollment Status'];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    const className = `${r.class_name ?? ''} ${r.class_stream ?? ''}`.trim() || '—';
    const regDate = r.created_at ? new Date(r.created_at).toLocaleDateString() : '—';
    lines.push([
      r.admission_no, r.full_name, r.gender === 'M' ? 'Male' : 'Female', className,
      r.date_of_birth ? new Date(r.date_of_birth).toLocaleDateString() : '—',
      r.guardian_name, r.guardian_phone, regDate,
      r.is_active ? 'Active' : 'Inactive', r.enrollment_status,
    ].map(csvCell).join(','));
  }
  return new Response(`\uFEFF${lines.join('\r\n')}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${baseName}.csv"`,
    },
  });
}

async function xlsxResponse(rows: any[], baseName: string) {
  const XLSXMod = await import('xlsx');
  const XLSX = XLSXMod.default ?? XLSXMod;
  const wsData = [
    ['Student ID', 'Full Name', 'Gender', 'Class', 'Date of Birth', 'Guardian Name', 'Guardian Phone', 'Registered', 'Status', 'Enrollment Status'],
  ];
  for (const r of rows) {
    const className = `${r.class_name ?? ''} ${r.class_stream ?? ''}`.trim() || '—';
    const regDate = r.created_at ? new Date(r.created_at).toLocaleDateString() : '—';
    wsData.push([
      r.admission_no, r.full_name, r.gender === 'M' ? 'Male' : 'Female', className,
      r.date_of_birth ? new Date(r.date_of_birth).toLocaleDateString() : '—',
      r.guardian_name, r.guardian_phone, regDate,
      r.is_active ? 'Active' : 'Inactive', r.enrollment_status,
    ]);
  }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  // Set column widths
  const widths = [15, 30, 10, 25, 15, 25, 20, 15, 12, 15];
  ws['!cols'] = widths.map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
  return new Response(Buffer.from(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
    },
  });
}

async function pdfResponse(rows: any[], baseName: string) {
  const chromiumMod = await import('@sparticuz/chromium');
  const puppeteerMod = await import('puppeteer-core');
  const chromium = chromiumMod.default ?? chromiumMod;
  const puppeteer = puppeteerMod.default ?? puppeteerMod;

  const executablePath = await chromium.executablePath?.() ?? undefined;
  const browser = await puppeteer.launch({
    args: chromium.args,
    defaultViewport: chromium.defaultViewport,
    executablePath,
    headless: true,
  });

  try {
    const page = await browser.newPage();
    const classRows = rows.map((r) => {
      const className = `${r.class_name ?? ''} ${r.class_stream ?? ''}`.trim() || '—';
      const regDate = r.created_at ? new Date(r.created_at).toLocaleDateString() : '—';
      return `<tr>
        <td>${r.admission_no}</td>
        <td>${r.full_name}</td>
        <td>${r.gender === 'M' ? 'Male' : 'Female'}</td>
        <td>${className}</td>
        <td>${r.date_of_birth ? new Date(r.date_of_birth).toLocaleDateString() : '—'}</td>
        <td>${r.guardian_name || '—'}</td>
        <td>${r.guardian_phone || '—'}</td>
        <td>${regDate}</td>
        <td>${r.is_active ? 'Active' : 'Inactive'}</td>
        <td>${r.enrollment_status}</td>
      </tr>`;
    }).join('');

    const html = `
<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 1cm; }
body { font-family: 'DejaVu Sans', sans-serif; font-size: 9px; }
h1 { font-size: 16px; text-align: center; margin-bottom: 8px; }
.subtitle { text-align: center; font-size: 11px; color: #666; margin-bottom: 16px; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #999; padding: 4px 6px; text-align: left; }
th { background: #f0f0f0; font-weight: bold; text-align: left; }
tr:nth-child(even) td { background: #fafafa; }
</style></head><body>
<h1>Student Register</h1>
<p class="subtitle">Generated ${new Date().toLocaleDateString()} · Total: ${rows.length} student${rows.length === 1 ? '' : 's'}</p>
<table>
<thead><tr>
<th>Student ID</th><th>Full Name</th><th>Gender</th><th>Class</th><th>Date of Birth</th><th>Guardian Name</th><th>Guardian Phone</th><th>Registered</th><th>Status</th><th>Enrollment Status</th>
</tr></thead>
<tbody>${classRows}</tbody>
</table>
</body></html>`;

    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdfBuffer = await page.pdf({ format: 'A4', landscape: true, printBackground: true });
    return new Response(Buffer.from(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: `PDF generation failed: ${err?.message ?? String(err)}` }, { status: 500 });
  } finally {
    await browser.close();
  }
}
