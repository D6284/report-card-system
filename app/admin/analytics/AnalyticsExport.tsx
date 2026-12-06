'use client';

import { useState } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';

export interface AnalyticsExportPayload {
  meta: { class: string; year: string; term: string; subject: string };
  summary: { label: string; value: string }[];
  subjects: { name: string; average: number }[];
  passFail: { name: string; value: number }[];
  trend: { label: string; average: number }[];
  students: { rank: number; name: string; average: number; status: string; position: number | null }[];
  top: { name: string; average: number }[];
  support: { name: string; average: number }[];
}

type Sheet = { name: string; aoa: (string | number)[][] };

function buildSheets(payload: AnalyticsExportPayload): Sheet[] {
  const generated = new Date().toLocaleString();
  return [
    {
      name: 'Summary',
      aoa: [
        ['Academic analytics & insights'],
        ['Class', payload.meta.class],
        ['Academic year', payload.meta.year],
        ['Term', payload.meta.term],
        ['Subject', payload.meta.subject],
        ['Generated', generated],
        [],
        ['Metric', 'Value'],
        ...payload.summary.map((row) => [row.label, row.value]),
      ],
    },
    {
      name: 'Subject performance',
      aoa: [['Subject', 'Average (/20)'], ...payload.subjects.map((row) => [row.name, row.average])],
    },
    {
      name: 'Pass fail',
      aoa: [['Outcome', 'Students'], ...payload.passFail.map((row) => [row.name, row.value])],
    },
    {
      name: 'Trend',
      aoa: [['Period', 'Average (/20)'], ...payload.trend.map((row) => [row.label, row.average])],
    },
    {
      name: 'Student averages',
      aoa: [
        ['Rank', 'Student', 'Average (/20)', 'Status', 'Position'],
        ...payload.students.map((row) => [row.rank, row.name, row.average, row.status, row.position ?? '']),
      ],
    },
    {
      name: 'Top performers',
      aoa: [['Student', 'Average (/20)'], ...payload.top.map((row) => [row.name, row.average])],
    },
    {
      name: 'Needs support',
      aoa: [['Student', 'Average (/20)'], ...payload.support.map((row) => [row.name, row.average])],
    },
  ];
}

function fileName(ext: string) {
  return `analytics-${new Date().toISOString().slice(0, 10)}.${ext}`;
}

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvCell(value: unknown) {
  const text = value == null ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export default function AnalyticsExport({ payload }: { payload: AnalyticsExportPayload }) {
  const [busy, setBusy] = useState<'csv' | 'xlsx' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function downloadCsv() {
    setBusy('csv');
    setError(null);
    try {
      const lines: string[] = [];
      for (const sheet of buildSheets(payload)) {
        lines.push(csvCell(sheet.name));
        for (const row of sheet.aoa) lines.push(row.map(csvCell).join(','));
        lines.push('');
      }
      triggerDownload(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), fileName('csv'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the CSV file.');
    } finally {
      setBusy(null);
    }
  }

  async function downloadExcel() {
    setBusy('xlsx');
    setError(null);
    try {
      const mod = await import('xlsx');
      const XLSX = (mod as unknown as { default?: typeof mod }).default ?? mod;
      const wb = XLSX.utils.book_new();
      for (const sheet of buildSheets(payload)) {
        const ws = XLSX.utils.aoa_to_sheet(sheet.aoa);
        ws['!cols'] = [{ wch: 26 }, { wch: 34 }, { wch: 16 }, { wch: 14 }, { wch: 12 }];
        XLSX.utils.book_append_sheet(wb, ws, sheet.name);
      }
      const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
      triggerDownload(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName('xlsx'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the Excel file.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={downloadCsv} disabled={busy !== null} className="btn btn-secondary btn-sm">
        {busy === 'csv' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Download className="h-3 w-3" aria-hidden="true" />}
        CSV
      </button>
      <button type="button" onClick={downloadExcel} disabled={busy !== null} className="btn btn-primary btn-sm">
        {busy === 'xlsx' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />}
        Excel
      </button>
      {error && <span className="text-xs font-semibold text-red-600" role="alert">{error}</span>}
    </div>
  );
}
