import { parseDay } from '@/lib/showroom/format';
import type { ScooterUnit } from '@/types/showroom';

/** Whole days a scooter has been in stock (from its stock-in date to `today`). */
export function daysInStock(u: Pick<ScooterUnit, 'stockInDate'>, today: string): number {
  if (!u.stockInDate) return 0;
  return Math.max(0, Math.round((parseDay(today).getTime() - parseDay(u.stockInDate).getTime()) / 86400000));
}
