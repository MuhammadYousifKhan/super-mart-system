import type { Payment, PaymentKind } from '@/types/showroom';
import type { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_METHOD_LABEL } from '@/lib/showroom/derive';
import { round2, rs, todayStr } from '@/lib/showroom/format';

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  down_payment: 'Down payment',
  booking_token: 'Booking advance',
  sale_payment: 'Sale payment',
  installment: 'Installment',
  customer_payment: 'General payment',
  refund: 'Refund',
  trade_in: 'Trade-in',
  credit_applied: 'Credit used',
  supplier_payment: 'Payment to supplier',
  supplier_refund: 'Refund from supplier',
};

/** "Cash 5,000 + JazzCash 2,000" */
export function methodsText(p: Payment): string {
  if (!p.splits?.length) return p.kind === 'trade_in' ? 'Old scooter' : p.kind === 'credit_applied' ? 'Customer credit' : '-';
  return p.splits.map((s) => `${PAYMENT_METHOD_LABEL[s.method]}${p.splits.length > 1 ? ` ${rs(s.amount)}` : ''}`).join(' + ');
}

export interface InvoiceDue {
  id: string; // invoice id, or 'opening'
  number: string;
  date: string;
  total: number;
  paid: number;
  remaining: number;
}

/**
 * What is still owed on each supplier invoice: payments and returns are applied to the opening
 * balance and the invoices oldest first (FIFO), as suppliers usually count it.
 */
export function supplierInvoiceDues(
  supplierId: string,
  data: ReturnType<typeof useShowroom>['data'],
  derived: ReturnType<typeof useShowroom>['derived']
): InvoiceDue[] {
  const sup = derived.supplierById.get(supplierId);
  const entries = derived.ledger.filter((e) => e.book === 'supplier' && e.ownerId === supplierId);
  // Everything that reduces what we owe, less anything that adds to it other than invoices/opening.
  let pool = 0;
  for (const e of entries) {
    pool += e.debit;
    if (e.source !== 'purchase' && e.source !== 'opening') pool -= e.credit;
  }
  const items: InvoiceDue[] = [];
  if (sup && sup.openingBalance > 0) {
    items.push({ id: 'opening', number: 'Opening', date: sup.createdAt.slice(0, 10), total: sup.openingBalance, paid: 0, remaining: sup.openingBalance });
  }
  const invoices = data.purchase_invoices
    .filter((p) => !p.isDeleted && p.status === 'posted' && p.supplierId === supplierId)
    .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));
  for (const inv of invoices) items.push({ id: inv.id, number: inv.number, date: inv.date, total: inv.total, paid: 0, remaining: inv.total });
  for (const it of items) {
    const apply = Math.max(0, Math.min(pool, it.total));
    it.paid = round2(apply);
    it.remaining = round2(it.total - apply);
    pool = round2(pool - apply);
  }
  return items;
}

/** Days between a YYYY-MM-DD day and today. */
export function daysSince(day: string | undefined, today = todayStr()): number {
  if (!day) return 0;
  const a = new Date(`${day.slice(0, 10)}T00:00:00`);
  const b = new Date(`${today}T00:00:00`);
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}
