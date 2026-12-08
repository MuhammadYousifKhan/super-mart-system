import { endOfMonth, format, startOfMonth, startOfYear, subDays, subMonths } from 'date-fns';
import { parseLocalDate, toLocalISODate } from '@/lib/dates';
import type { DateRange } from '@/lib/reports';

/** Period choices shared by Reports and Expenses. */
export type Preset = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'custom';

export const PRESET_OPTIONS: Array<{ value: Preset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'thisYear', label: 'This year' },
  { value: 'custom', label: 'Custom dates' },
];

export function presetRange(preset: Preset): DateRange {
  const now = new Date();
  const d = toLocalISODate;
  switch (preset) {
    case 'today':
      return { from: d(now), to: d(now) };
    case 'yesterday':
      return { from: d(subDays(now, 1)), to: d(subDays(now, 1)) };
    case 'last7':
      return { from: d(subDays(now, 6)), to: d(now) };
    case 'lastMonth': {
      const m = subMonths(now, 1);
      return { from: d(startOfMonth(m)), to: d(endOfMonth(m)) };
    }
    case 'thisYear':
      return { from: d(startOfYear(now)), to: d(now) };
    case 'thisMonth':
    default:
      return { from: d(startOfMonth(now)), to: d(now) };
  }
}

/** "12 Dec 2026" */
export const fmtDay = (day: string) => format(parseLocalDate(day), 'dd MMM yyyy');

/** "12 Dec 2026" or "1 Dec 2026 to 12 Dec 2026"; empty for an invalid range. */
export function periodLabel(range: DateRange): string {
  if (!range.from || !range.to || range.from > range.to) return '';
  return range.from === range.to ? fmtDay(range.from) : `${fmtDay(range.from)} to ${fmtDay(range.to)}`;
}
