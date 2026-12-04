/**
 * Warranty claims: is a part still inside its warranty, which scooters can be claimed on, and
 * the labels used on screen. The claim itself is saved by createWarrantyClaim in data/actions.ts.
 */
import type { ScooterUnit, ShowroomData, WarrantyClaim, WarrantyClaimStatus } from '@/types/showroom';
import type { Derived } from './derive';
import { dayOf, fmtDate } from './format';
import { addPeriods } from './installments';

export const CLAIM_STATUS_LABEL: Record<WarrantyClaimStatus, string> = {
  received: 'Received',
  with_supplier: 'With supplier',
  resolved: 'Resolved',
  rejected: 'Rejected',
  closed: 'Closed',
};

/** The next step of the usual flow, as a button label. */
export const CLAIM_NEXT: Partial<Record<WarrantyClaimStatus, { status: WarrantyClaimStatus; label: string }>> = {
  received: { status: 'with_supplier', label: 'Send to supplier' },
  with_supplier: { status: 'resolved', label: 'Mark resolved' },
  resolved: { status: 'closed', label: 'Hand back & close' },
  rejected: { status: 'closed', label: 'Hand back & close' },
};

export interface Coverage {
  inWarranty: boolean;
  note: string;
  start?: string;
  end?: string;
  kmLimit?: number;
}

/** The sale that put this scooter in the customer's hands, if it was delivered and not returned. */
export function deliveredSaleOf(unit: ScooterUnit, d: Derived) {
  const sale = unit.saleId ? d.saleById.get(unit.saleId) : undefined;
  return sale && (sale.status === 'open' || sale.status === 'paid') ? sale : undefined;
}

/** Claim on the scooter as a whole: covered while any of its part warranties is still running. */
export const WHOLE_SCOOTER = 'Whole scooter';

/** A spare part sold over the counter: covered for the part's own warranty months from the sale date. */
export function partCoverage(d: Derived, partId: string, saleId: string, date: string): Coverage {
  const part = d.partById.get(partId);
  const sale = d.saleById.get(saleId);
  if (!part || !sale) return { inWarranty: false, note: 'Sale or part not found.' };
  if (sale.status !== 'open' && sale.status !== 'paid') return { inWarranty: false, note: 'This sale was not completed.' };
  const start = dayOf(sale.deliveredAt || sale.date);
  const months = part.warrantyMonths || 0;
  if (!months) return { inWarranty: false, note: `${part.name} has no warranty.`, start };
  const end = addPeriods(start, months, 'monthly');
  if (date > end) return { inWarranty: false, note: `${part.name} warranty ended on ${fmtDate(end)}.`, start, end };
  return { inWarranty: true, note: `${part.name} is covered until ${fmtDate(end)}.`, start, end };
}

/** Was `part` of this scooter inside its warranty (months and km) on `date`? */
export function claimCoverage(d: Derived, unit: ScooterUnit, part: string, date: string, odometerKm?: number): Coverage {
  const sale = deliveredSaleOf(unit, d);
  if (!sale) return { inWarranty: false, note: 'This scooter has not been delivered to a customer.' };
  const start = dayOf(sale.deliveredAt || sale.date);
  const name = part.trim().toLowerCase();
  if (part === WHOLE_SCOOTER) {
    const ends = (d.modelById.get(unit.modelId)?.warranty || [])
      .map((t) => ((t.months || 0) + (t.extraMonths || 0) ? addPeriods(start, (t.months || 0) + (t.extraMonths || 0), 'monthly') : ''))
      .filter(Boolean)
      .sort();
    const last = ends[ends.length - 1];
    if (!last) return { inWarranty: false, note: 'No warranty terms on this model.', start };
    return last >= date
      ? { inWarranty: true, note: `Scooter is covered until ${fmtDate(last)} (longest part warranty).`, start, end: last }
      : { inWarranty: false, note: `All part warranties ended by ${fmtDate(last)}.`, start, end: last };
  }
  const term = d.modelById.get(unit.modelId)?.warranty.find((w) => w.part.trim().toLowerCase() === name);
  if (!name) return { inWarranty: false, note: 'Choose the part.', start };
  if (!term) return { inWarranty: false, note: `No warranty term for "${part.trim()}" on this model.`, start };
  const months = (term.months || 0) + (term.extraMonths || 0);
  const end = months ? addPeriods(start, months, 'monthly') : undefined;
  const kmLimit = term.km || undefined;
  if (end && date > end) return { inWarranty: false, note: `${term.part} warranty ended on ${fmtDate(end)}.`, start, end, kmLimit };
  if (kmLimit && odometerKm !== undefined && odometerKm > kmLimit) {
    return { inWarranty: false, note: `${term.part} warranty is limited to ${kmLimit.toLocaleString()} km; the scooter has done ${odometerKm.toLocaleString()} km.`, start, end, kmLimit };
  }
  const bits = [end ? `until ${fmtDate(end)}` : '', kmLimit ? `up to ${kmLimit.toLocaleString()} km` : ''].filter(Boolean).join(' and ');
  return { inWarranty: true, note: `${term.part} is covered${bits ? ` ${bits}` : ''}.`, start, end, kmLimit };
}

/** Claims that are still being worked on (not closed). */
export function openClaims(data: ShowroomData): WarrantyClaim[] {
  return data.warranty_claims.filter((c) => !c.isDeleted && c.status !== 'closed');
}
