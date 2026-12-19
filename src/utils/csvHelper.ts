import * as XLSX from 'xlsx';

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<unknown>>,
  options?: { colWidths?: number[]; numberCols?: number[] }
): void {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  const widths =
    options?.colWidths ||
    headers.map((h, colIdx) => {
      let maxLen = h.length + 4;
      for (const r of rows) {
        const len = String(r[colIdx] ?? '').length + 3;
        if (len > maxLen) maxLen = len;
      }
      return Math.min(45, Math.max(12, maxLen));
    });
  ws['!cols'] = widths.map((wch) => ({ wch }));

  if (headers.length > 0) {
    const lastCol = XLSX.utils.encode_col(headers.length - 1);
    const lastRow = Math.max(1, rows.length + 1);
    ws['!autofilter'] = { ref: `A1:${lastCol}${lastRow}` };
  }

  if (options?.numberCols && options.numberCols.length > 0) {
    for (let rIdx = 1; rIdx <= rows.length; rIdx++) {
      for (const cIdx of options.numberCols) {
        const addr = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
        const cell = ws[addr];
        if (cell && typeof cell.v === 'number') {
          cell.z = '#,##0';
        }
      }
    }
  }

  const wb = XLSX.utils.book_new();
  const safeSheet = sheetName.slice(0, 31) || 'Sheet1';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

function splitCsvLines(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function parseCsvText(text: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const matrix = splitCsvLines(text);
  if (matrix.length === 0) return { headers: [], rows: [] };
  const rawHeaders = matrix[0];
  const normalizedHeaders = rawHeaders.map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols.some((c) => c !== '')) continue;
    const obj: Record<string, string> = {};
    normalizedHeaders.forEach((h, idx) => {
      if (h) obj[h] = (cols[idx] ?? '').trim();
    });
    rows.push(obj);
  }
  return { headers: normalizedHeaders, rows };
}

export async function parseSpreadsheetFile(file: File): Promise<{
  headers: string[];
  rows: Record<string, string>[];
}> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    return parseCsvText(text);
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return { headers: [], rows: [] };
  const ws = wb.Sheets[firstSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    raw: false,
  });
  if (!matrix || matrix.length === 0) return { headers: [], rows: [] };

  const rawHeaders = (matrix[0] || []).map((h) => String(h ?? '').trim());
  const normalizedHeaders = rawHeaders.map((h) => h.toLowerCase().replace(/\s+/g, ''));

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i] || [];
    const strCols = cols.map((c) => String(c ?? '').trim());
    if (!strCols.some((c) => c !== '')) continue;
    const obj: Record<string, string> = {};
    normalizedHeaders.forEach((h, idx) => {
      if (h) obj[h] = strCols[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers: normalizedHeaders, rows };
}

export function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object') {
    const maybe = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      return maybe.toMillis();
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function formatDateYYYYMMDD(msOrTs: unknown): string {
  const ms = timestampToMs(msOrTs);
  if (!ms) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimeHHMM(msOrTs: unknown): string {
  const ms = timestampToMs(msOrTs);
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateTimeShort(msOrTs: unknown): string {
  const ms = timestampToMs(msOrTs);
  if (!ms) return '';
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export function formatIsoToDDMMYY(iso?: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
}
