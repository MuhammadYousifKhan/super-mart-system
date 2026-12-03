import { format, isValid, parseISO } from 'date-fns';

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const round0 = (n: number) => Math.round(Number(n) || 0);

const NBSP = String.fromCharCode(160);

/** Rs 275,000 (no decimals unless the amount has paisa). A no-break space keeps "Rs" with the number. */
export function rs(amount: number | undefined | null): string {
  const n = Number(amount) || 0;
  const hasFraction = Math.abs(n - Math.round(n)) > 0.004;
  return `Rs${NBSP}${n.toLocaleString('en-PK', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

/** 275,000 (no currency). */
export function num(n: number | undefined | null, decimals = 0): string {
  return (Number(n) || 0).toLocaleString('en-PK', { maximumFractionDigits: decimals });
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const nowIso = () => new Date().toISOString();

/** Today as YYYY-MM-DD in local time. */
export function todayStr(d: Date = new Date()): string {
  return format(d, 'yyyy-MM-dd');
}

/** YYYY-MM-DD of an ISO date-time, in local time. */
export function dayOf(iso: string | undefined): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return isValid(d) ? format(d, 'yyyy-MM-dd') : '';
}

/** A local date (YYYY-MM-DD) parsed as local midnight. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 03 Dec 2026 */
export function fmtDate(value: string | undefined | null): string {
  if (!value) return '-';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDay(value) : parseISO(value);
  return isValid(d) ? format(d, 'dd MMM yyyy') : '-';
}

/** 03 Dec 2026, 04:15 PM */
export function fmtDateTime(value: string | undefined | null): string {
  if (!value) return '-';
  const d = parseISO(value);
  return isValid(d) ? format(d, 'dd MMM yyyy, hh:mm a') : '-';
}

/** A date chosen in a form (YYYY-MM-DD) as an ISO date-time: today keeps the current time. */
export function dayToIso(day: string): string {
  if (!day) return nowIso();
  if (day === todayStr()) return nowIso();
  const d = parseDay(day);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}

/** Motor, chassis and serial numbers: upper case, no extra spaces. */
export function normSerial(s: string | undefined | null): string {
  return String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/** 35202-1234567-1 */
export function formatCnic(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export const isValidCnic = (s: string | undefined) => !s || /^\d{5}-\d{7}-\d$/.test(s);

/** Number typed in a form: empty or invalid -> fallback. */
export function toNum(text: string | number | undefined | null, fallback = 0): number {
  if (typeof text === 'number') return Number.isFinite(text) ? text : fallback;
  const t = String(text ?? '').replace(/,/g, '').trim();
  if (!t) return fallback;
  const n = Number(t);
  return Number.isFinite(n) ? n : fallback;
}

/** Next document number: S-00001, R-00012 ... (highest existing + 1). */
export function nextNumber(prefix: string, existing: Iterable<string | undefined>): string {
  let max = 0;
  const re = new RegExp(`^${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(\\d+)$`);
  for (const n of existing) {
    const m = n && re.exec(n);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${String(max + 1).padStart(5, '0')}`;
}

/** International phone for WhatsApp links: 03001234567 -> 923001234567. */
export function waPhone(phone: string | undefined): string {
  const d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('92')) return d;
  if (d.startsWith('0')) return `92${d.slice(1)}`;
  return d;
}

export function monthKey(day: string): string {
  return day.slice(0, 7);
}

export function fmtMonth(key: string): string {
  const d = parseDay(`${key}-01`);
  return isValid(d) ? format(d, 'MMM yyyy') : key;
}
