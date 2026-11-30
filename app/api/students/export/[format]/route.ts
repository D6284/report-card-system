import { NextResponse } from 'next/server';
import { fetchStudentExportRows } from '@/lib/students/export-data';
import { csvResponse, xlsxResponse, pdfResponse } from '@/lib/students/export-response';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ format: string }> }) {
  const { format } = await params;
  const f = String(format).toLowerCase();
  const searchParams = new URL(req.url).searchParams;
  const rows = await fetchStudentExportRows(searchParams);

  const dateStr = new Date().toISOString().slice(0, 10);
  const baseName = `students-${dateStr}`;

  if (f === 'csv') return csvResponse(rows, baseName);
  if (f === 'xlsx') return xlsxResponse(rows, baseName);
  if (f === 'pdf') return pdfResponse(rows, baseName);
  return NextResponse.json({ error: 'Invalid format. Use csv, xlsx, or pdf.' }, { status: 400 });
}
