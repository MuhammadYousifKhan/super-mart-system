import { endOfMonth, endOfWeek, endOfYear, startOfMonth, startOfWeek, startOfYear, subMonths } from 'date-fns';
import { fmtDate, todayStr } from '@/lib/showroom/format';
import type { DateRange } from '@/lib/showroom/reports';

export type Preset = 'today' | 'week' | 'month' | 'last_month' | 'year' | 'all' | 'custom';

export const PRESET_LABEL: Record<Preset, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  last_month: 'Last month',
  year: 'This year',
  all: 'All time',
  custom: 'Custom dates',
};

export function presetRange(p: Preset, now = new Date()): DateRange {
  switch (p) {
    case 'today':
      return { from: todayStr(now), to: todayStr(now) };
    case 'week':
      return { from: todayStr(startOfWeek(now, { weekStartsOn: 1 })), to: todayStr(endOfWeek(now, { weekStartsOn: 1 })) };
    case 'month':
      return { from: todayStr(startOfMonth(now)), to: todayStr(endOfMonth(now)) };
    case 'last_month': {
      const m = subMonths(now, 1);
      return { from: todayStr(startOfMonth(m)), to: todayStr(endOfMonth(m)) };
    }
    case 'year':
      return { from: todayStr(startOfYear(now)), to: todayStr(endOfYear(now)) };
    default:
      return {};
  }
}

export function rangeLabel(r: DateRange): string {
  if (!r.from && !r.to) return 'All time';
  if (r.from && r.to && r.from === r.to) return fmtDate(r.from);
  if (r.from && !r.to) return `From ${fmtDate(r.from)}`;
  if (!r.from && r.to) return `Up to ${fmtDate(r.to)}`;
  return `${fmtDate(r.from)} to ${fmtDate(r.to)}`;
}
