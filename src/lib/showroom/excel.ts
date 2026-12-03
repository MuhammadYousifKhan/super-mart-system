/**
 * Excel (.xlsx) reading and writing for imports, templates and exports.
 * Reading accepts .xlsx and .csv. Header names are matched case-insensitively, ignoring spaces,
 * brackets and punctuation, so "Chassis No." and "chassis number" both work with a little help
 * from the aliases each import gives.
 */
import readXlsxSheet from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import { todayStr } from './format';

export type Cell = string | number | boolean | Date | null | undefined;

/** "Chassis No." -> "chassisno" */
export const headerKey = (h: unknown) =>
  String(h ?? '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '');

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** All rows of the first sheet as arrays of cells (header row included). */
export async function readSheetRows(file: File): Promise<Cell[][]> {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    const raw = await file.text();
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    return parseCsv(text);
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel .xlsx file (or .csv). Old .xls files: open in Excel and "Save As" .xlsx.');
  const sheets = await readXlsxSheet(file);
  return (sheets[0]?.data || []) as Cell[][];
}

/**
 * Rows as objects keyed by the template's field names. `columns` maps field -> header aliases.
 * Blank rows are skipped. `rowNumber` is the Excel row number (for error messages).
 */
export async function readTable<F extends string>(
  file: File,
  columns: Record<F, string[]>
): Promise<{ rows: Array<Record<F, Cell> & { rowNumber: number }>; missing: F[] }> {
  const all = await readSheetRows(file);
  const headerIdx = all.findIndex((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (headerIdx < 0) return { rows: [], missing: Object.keys(columns) as F[] };
  const header = all[headerIdx].map(headerKey);
  const colIndex = {} as Record<F, number>;
  const missing: F[] = [];
  for (const field of Object.keys(columns) as F[]) {
    const keys = [field, ...columns[field]].map(headerKey);
    const idx = header.findIndex((h) => keys.includes(h));
    colIndex[field] = idx;
    if (idx < 0) missing.push(field);
  }
  const rows: Array<Record<F, Cell> & { rowNumber: number }> = [];
  for (let r = headerIdx + 1; r < all.length; r++) {
    const line = all[r];
    if (!line || line.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    const obj: Record<string, Cell> = {};
    for (const field of Object.keys(columns) as F[]) obj[field] = colIndex[field] >= 0 ? line[colIndex[field]] : undefined;
    rows.push({ ...(obj as Record<F, Cell>), rowNumber: r + 1 });
  }
  return { rows, missing };
}

export const cellText = (v: Cell): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return todayStr(v);
  return String(v).trim();
};

/** Number from a cell ("1,25,000" and "Rs 1,000" work). NaN when it is not a number. */
export const cellNum = (v: Cell): number => {
  if (typeof v === 'number') return v;
  const t = cellText(v).replace(/rs\.?|pkr|,|\s/gi, '');
  if (!t) return NaN;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** Several values in one cell: "B1, B2" or "B1 / B2". */
export const cellList = (v: Cell): string[] =>
  cellText(v)
    .split(/[,;/|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Downloads an .xlsx file with one or more sheets. The first row of each sheet is bold. */
export async function downloadXlsx(fileName: string, sheets: Array<{ name: string; rows: Cell[][]; widths?: number[] }>) {
  const toCells = (rows: Cell[][]) =>
    rows.map((r, i) =>
      r.map((v) => {
        if (v === null || v === undefined || v === '') return null;
        const value = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v;
        return i === 0 ? { value, fontWeight: 'bold' as const } : { value };
      })
    );
  const name = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  await writeXlsxFile(
    sheets.map((s) => ({
      data: toCells(s.rows),
      sheet: s.name.slice(0, 31),
      columns: s.widths?.map((width) => ({ width })),
    })),
    {}
  ).toFile(name);
}
