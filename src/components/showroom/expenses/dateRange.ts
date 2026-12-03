import { endOfMonth, endOfWeek, endOfYear, startOfMonth, startOfWeek, startOfYear, subMonths } from 'date-fns';
import { todayStr } from '@/lib/showroom/format';

export type RangePreset = 'today' | 'week' | 'month' | 'last_month' | 'year' | 'all' | 'custom';

export interface DateRange {
  preset: RangePreset;
  from: string; // YYYY-MM-DD, '' = no limit
  to: string;
}

export const PRESET_LABEL: Record<RangePreset, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  last_month: 'Last month',
  year: 'This year',
  all: 'All time',
  custom: 'Custom dates',
};

export function rangeFor(preset: RangePreset, current?: DateRange): DateRange {
  const now = new Date();
  switch (preset) {
    case 'today':
      return { preset, from: todayStr(now), to: todayStr(now) };
    case 'week':
      return { preset, from: todayStr(startOfWeek(now, { weekStartsOn: 1 })), to: todayStr(endOfWeek(now, { weekStartsOn: 1 })) };
    case 'month':
      return { preset, from: todayStr(startOfMonth(now)), to: todayStr(endOfMonth(now)) };
    case 'last_month': {
      const last = subMonths(now, 1);
      return { preset, from: todayStr(startOfMonth(last)), to: todayStr(endOfMonth(last)) };
    }
    case 'year':
      return { preset, from: todayStr(startOfYear(now)), to: todayStr(endOfYear(now)) };
    case 'all':
      return { preset, from: '', to: '' };
    default:
      return { preset: 'custom', from: current?.from || todayStr(startOfMonth(now)), to: current?.to || todayStr(now) };
  }
}

/** True when a YYYY-MM-DD day falls inside the range. */
export const inRange = (day: string, r: DateRange) => (!r.from || day >= r.from) && (!r.to || day <= r.to);

