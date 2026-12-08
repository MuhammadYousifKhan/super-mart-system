import type {
  Installment,
  InstallmentFrequency,
  InstallmentPlan,
  LateFeeType,
  PaymentAllocation,
  Sale,
} from '@/types/showroom';
import { isDelivered, lateFeeDay, revenueDate, type Derived } from './derive';
import { cmpText, parseDay, round0, round2, todayStr } from './format';

/** Date `n` periods after `start` (YYYY-MM-DD). Monthly keeps the day of month where it can. */
export function addPeriods(start: string, n: number, frequency: InstallmentFrequency): string {
  const d = parseDay(start);
  if (frequency === 'weekly') {
    d.setDate(d.getDate() + 7 * n);
    return todayStr(d);
  }
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return todayStr(target);
}

export interface PlanInput {
  price: number;
  downPayment: number;
  count: number;
  frequency: InstallmentFrequency;
  markupPct: number;
  firstDueDate: string;
}

export interface PlanPreview {
  financed: number;
  markupAmount: number;
  financedTotal: number;
  installmentAmount: number;
  schedule: Array<{ seq: number; dueDate: string; amount: number }>;
  /** What the customer pays in all: down payment + installments. */
  grandTotal: number;
}

/**
 * Works out an installment plan. Markup is charged on the amount financed (price - down payment).
 * Installments are whole rupees; the last one takes the rounding difference.
 */
export function previewPlan(input: PlanInput): PlanPreview {
  const count = Math.max(1, Math.floor(input.count || 1));
  const financed = Math.max(0, round2(input.price - input.downPayment));
  const markupAmount = round0((financed * (input.markupPct || 0)) / 100);
  const financedTotal = round2(financed + markupAmount);
  const each = Math.floor(financedTotal / count);
  const schedule = Array.from({ length: count }, (_, i) => ({
    seq: i + 1,
    dueDate: addPeriods(input.firstDueDate, i, input.frequency),
    amount: i === count - 1 ? round2(financedTotal - each * (count - 1)) : each,
  }));
  return {
    financed,
    markupAmount,
    financedTotal,
    installmentAmount: each,
    schedule,
    grandTotal: round2(input.downPayment + financedTotal),
  };
}

export function lateFeeFor(plan: Pick<InstallmentPlan, 'lateFeeType' | 'lateFeeValue'>, installmentAmount: number): number {
  if (!plan.lateFeeValue) return 0;
  return plan.lateFeeType === 'percent' ? round0((installmentAmount * plan.lateFeeValue) / 100) : round0(plan.lateFeeValue);
}

export const LATE_FEE_TYPE_LABEL: Record<LateFeeType, string> = { fixed: 'Fixed amount', percent: '% of installment' };

/**
 * Installments that are overdue past the grace days and have no late fee yet. The fee date is
 * fixed by the due date, so whichever PC charges it, the result is the same.
 */
export function lateFeesDue(d: Derived, today = todayStr()): Array<Pick<Installment, 'id' | 'lateFee' | 'lateFeeAssessedAt'>> {
  const out: Array<Pick<Installment, 'id' | 'lateFee' | 'lateFeeAssessedAt'>> = [];
  // Only installments with something still to pay are looked at, not every installment ever made.
  for (const i of d.openInstallments.values()) {
    if (i.lateFee || i.dueDate >= today) continue;
    const sale = d.saleById.get(i.saleId);
    const plan = sale?.plan;
    if (!sale || !plan?.lateFeeEnabled || sale.status === 'returned' || sale.status === 'cancelled') continue;
    const feeDay = lateFeeDay(i.dueDate, plan.graceDays || 0);
    if (feeDay > today) continue;
    const fin = d.instFin.get(i.id);
    if (!fin || fin.remaining <= 0.5) continue;
    const fee = lateFeeFor(plan, i.amount);
    if (fee > 0) out.push({ id: i.id, lateFee: fee, lateFeeAssessedAt: `${feeDay}T00:00:00.000Z` });
  }
  return out;
}

/** Open (delivered, not fully paid) sales of a customer, oldest first. */
export function openSalesOf(customerId: string, d: Derived): Sale[] {
  return (d.salesByCustomer.get(customerId) || [])
    .filter((s) => isDelivered(s) && s.status !== 'returned')
    .filter((s) => (d.saleFin.get(s.id)?.balance || 0) > 0.5)
    .sort((a, b) => cmpText(revenueDate(a), revenueDate(b)) || cmpText(a.createdAt, b.createdAt));
}

/**
 * How a receipt is applied: to the given sale (or the customer's open sales, oldest first).
 * Within a sale, any non-installment balance (e.g. an unpaid part of the down payment) is paid
 * first, then installments oldest first; a part-paid installment keeps its remainder.
 * Whatever is left over becomes customer credit.
 */
export function allocateReceipt(args: {
  amount: number;
  customerId: string;
  saleId?: string;
  derived: Derived;
}): { allocations: PaymentAllocation[]; unallocated: number } {
  const { derived: d } = args;
  let left = round2(args.amount);
  const allocations: PaymentAllocation[] = [];
  const sales = args.saleId
    ? [d.saleById.get(args.saleId)].filter((s): s is Sale => !!s)
    : openSalesOf(args.customerId, d);

  for (const sale of sales) {
    if (left <= 0) break;
    const fin = d.saleFin.get(sale.id);
    if (!fin || fin.balance <= 0) continue;
    const insts = (d.installmentsBySale.get(sale.id) || []).filter((i) => (d.instFin.get(i.id)?.remaining || 0) > 0);
    const instRemaining = round2(insts.reduce((t, i) => t + (d.instFin.get(i.id)?.remaining || 0), 0));
    const nonInst = Math.max(0, round2(fin.balance - instRemaining));
    if (nonInst > 0 && left > 0) {
      const a = Math.min(left, nonInst);
      allocations.push({ saleId: sale.id, amount: round2(a) });
      left = round2(left - a);
    }
    for (const i of insts) {
      if (left <= 0) break;
      const rem = d.instFin.get(i.id)?.remaining || 0;
      const a = Math.min(left, rem);
      if (a <= 0) continue;
      allocations.push({ saleId: sale.id, installmentId: i.id, amount: round2(a) });
      left = round2(left - a);
    }
  }
  return { allocations, unallocated: Math.max(0, left) };
}
