import { format, isValid, parseISO } from 'date-fns';

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const round0 = (n: number) => Math.round(Number(n) || 0);

const NBSP = String.fromCharCode(160);

// Formatters are built once: toLocaleString with options builds a new one on every call, which
// made a table of amounts the slowest thing on the screen.
const WHOLE = new Intl.NumberFormat('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const PAISA = new Intl.NumberFormat('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BY_DECIMALS = new Map<number, Intl.NumberFormat>();

/** Rs 275,000 (no decimals unless the amount has paisa). A no-break space keeps "Rs" with the number. */
export function rs(amount: number | undefined | null): string {
  const n = Number(amount) || 0;
  const hasFraction = Math.abs(n - Math.round(n)) > 0.004;
  return `Rs${NBSP}${(hasFraction ? PAISA : WHOLE).format(n)}`;
}

/** 275,000 (no currency). */
export function num(n: number | undefined | null, decimals = 0): string {
  let f = BY_DECIMALS.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('en-PK', { maximumFractionDigits: decimals });
    BY_DECIMALS.set(decimals, f);
  }
  return f.format(Number(n) || 0);
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const nowIso = () => new Date().toISOString();

/**
 * Plain text order, for sorting. ISO dates, YYYY-MM-DD days and document numbers sort correctly
 * this way, and it is many times quicker than localeCompare on a long list.
 */
export const cmpText = (a: string | undefined, b: string | undefined) => ((a || '') < (b || '') ? -1 : (a || '') > (b || '') ? 1 : 0);

const NAMES = new Intl.Collator();
/** Order for names and other text people read: the same order as localeCompare, but built once, so far quicker. */
export const cmpName = (a: string | undefined, b: string | undefined) => NAMES.compare(a || '', b || '');

/**
 * A quick test for "is this ISO time on one of these local days?" (YYYY-MM-DD, inclusive; either
 * end may be left out). For lists of many thousands of rows, where working out each row's day
 * with a Date is the slow part.
 */
export function dayRangeTest(from?: string, to?: string): (iso: string | undefined) => boolean {
  const start = (day: string, add: number) => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d + add).toISOString().slice(0, 19);
  };
  const lo = from ? start(from, 0) : '';
  const hi = to ? start(to, 1) : '￿';
  return (iso) => {
    if (!iso) return false;
    if (iso.length === 10) return (!from || iso >= from) && (!to || iso <= to);
    const last = iso.charCodeAt(iso.length - 1);
    // Times saved in UTC (ending in Z or +00:00) compare as text; anything else goes the slow, exact way.
    if (last === 90 || iso.endsWith('+00:00')) return iso >= lo && iso < hi;
    const day = dayOf(iso);
    return !!day && (!from || day >= from) && (!to || day <= to);
  };
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const plainYear = (d: Date) => d.getFullYear() >= 1000 && d.getFullYear() <= 9999;

/** YYYY-MM-DD of a date, in local time. */
function ymd(d: Date): string {
  if (!plainYear(d)) return format(d, 'yyyy-MM-dd');
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** The same dates are formatted again and again (every balance run, every table row): remember them. */
function remember(cache: Map<string, string>, key: string, value: string): string {
  if (cache.size > 100000) cache.clear();
  cache.set(key, value);
  return value;
}
const dayCache = new Map<string, string>();
const dateCache = new Map<string, string>();
const dateTimeCache = new Map<string, string>();

/** Today as YYYY-MM-DD in local time. */
export function todayStr(d: Date = new Date()): string {
  return ymd(d);
}

/**
 * For each UTC day: the local day at its start, the local day at its end, and (when they differ)
 * the UTC time of day ("HH:mm:ss") at which the local day changes. One entry per day of history,
 * so it never fills up the way a cache of every date-time would.
 */
const utcDays = new Map<string, { a: string; b: string; at: string } | null>();

/** Local day of an ISO time written in UTC ("...Z" or "...+00:00"), or undefined when it cannot tell. */
function localDayOfUtc(iso: string): string | undefined {
  const key = iso.slice(0, 10);
  let c = utcDays.get(key);
  if (c === undefined) {
    const start = new Date(`${key}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 86399999);
    // A day on which the clocks change (summer time) is left to the exact, slower way.
    if (!isValid(start) || !plainYear(start) || start.getTimezoneOffset() !== end.getTimezoneOffset()) c = null;
    else {
      const a = ymd(start);
      const b = ymd(end);
      c = { a, b, at: a === b ? '' : parseDay(b).toISOString().slice(11, 19) };
    }
    utcDays.set(key, c);
  }
  if (!c) return undefined;
  if (!c.at) return c.a;
  // Compare the time of day, HH:mm:ss, character by character (no new strings).
  for (let i = 0; i < 8; i++) {
    const x = iso.charCodeAt(11 + i);
    const y = c.at.charCodeAt(i);
    if (x !== y) return x > y ? c.b : c.a;
  }
  return c.b;
}

/** "YYYY-MM-DDTHH:mm:ss" followed by fractions and Z or +00:00. */
function isUtcIso(iso: string): boolean {
  if (iso.length < 20 || iso.charCodeAt(10) !== 84 || iso.charCodeAt(13) !== 58 || iso.charCodeAt(16) !== 58) return false;
  const last = iso.charCodeAt(iso.length - 1);
  return last === 90 || iso.endsWith('+00:00');
}

/** YYYY-MM-DD of an ISO date-time, in local time. */
export function dayOf(iso: string | undefined): string {
  if (!iso) return '';
  if (iso.length === 10 && DAY_ONLY.test(iso)) return iso;
  if (isUtcIso(iso)) {
    const day = localDayOfUtc(iso);
    if (day !== undefined) return day;
  }
  const hit = dayCache.get(iso);
  if (hit !== undefined) return hit;
  const d = new Date(iso);
  return remember(dayCache, iso, isValid(d) ? ymd(d) : '');
}

/** A local date (YYYY-MM-DD) parsed as local midnight. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 03 Dec 2026 */
export function fmtDate(value: string | undefined | null): string {
  if (!value) return '-';
  const hit = dateCache.get(value);
  if (hit !== undefined) return hit;
  const d = DAY_ONLY.test(value) ? parseDay(value) : parseISO(value);
  const text = !isValid(d)
    ? '-'
    : plainYear(d)
      ? `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
      : format(d, 'dd MMM yyyy');
  return remember(dateCache, value, text);
}

/** 03 Dec 2026, 04:15 PM */
export function fmtDateTime(value: string | undefined | null): string {
  if (!value) return '-';
  const hit = dateTimeCache.get(value);
  if (hit !== undefined) return hit;
  const d = parseISO(value);
  return remember(dateTimeCache, value, isValid(d) ? format(d, 'dd MMM yyyy, hh:mm a') : '-');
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
