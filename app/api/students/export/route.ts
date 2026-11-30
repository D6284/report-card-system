import { NextResponse } from 'next/server';
import { fetchStudentExportRows } from '@/lib/students/export-data';
import { csvResponse, xlsxResponse, pdfResponse } from '@/lib/students/export-response';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const format = (params.get('format') ?? 'csv').toLowerCase();
  const rows = await fetchStudentExportRows(params);

  const dateStr = new Date().toISOString().slice(0, 10);
  const baseName = `students-${dateStr}`;

  if (format === 'csv') return csvResponse(rows, baseName);
  if (format === 'xlsx') return xlsxResponse(rows, baseName);
  if (format === 'pdf') return pdfResponse(rows, baseName);
  return NextResponse.json({ error: 'Invalid format. Use csv, xlsx, or pdf.' }, { status: 400 });
}
