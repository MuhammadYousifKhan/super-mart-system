/**
 * Everything worked out from the documents instead of being stored: balances, ledgers, part
 * quantities, sale balances and installment remainders. Recomputed in memory whenever data changes,
 * so it is always consistent across PCs.
 */
import type {
  Account,
  Branch,
  Customer,
  Installment,
  Part,
  Payment,
  PurchaseInvoice,
  Sale,
  SaleStatus,
  ScooterModel,
  ScooterUnit,
  ShowroomData,
  Supplier,
  UnitStatus,
} from '@/types/showroom';
import { dayOf, round2, todayStr } from './format';

export type LedgerBook = 'customer' | 'supplier' | 'account';

export type LedgerSource =
  | 'opening'
  | 'sale'
  | 'sale_return'
  | 'return_deduction'
  | 'late_fee'
  | 'booking_forfeit'
  | 'payment'
  | 'reversal'
  | 'purchase'
  | 'purchase_extra'
  | 'purchase_return'
  | 'expense';

/**
 * One line in a ledger.
 * - customer book: debit = customer owes more, credit = customer paid / was credited. Balance = debit - credit.
 * - supplier book: credit = we owe more, debit = we paid / returned. Balance = credit - debit.
 * - account book (cash, bank, wallet): debit = money in, credit = money out. Balance = debit - credit.
 */
export interface LedgerEntry {
  id: string;
  date: string; // ISO date-time or YYYY-MM-DD
  day: string; // YYYY-MM-DD
  branchId?: string;
  book: LedgerBook;
  ownerId: string;
  debit: number;
  credit: number;
  source: LedgerSource;
  sourceId: string;
  ref: string;
  description: string;
}

export interface SaleFin {
  total: number;
  lateFees: number;
  paid: number;
  balance: number;
  status: SaleStatus;
}

export type InstallmentState = 'paid' | 'overdue' | 'due_today' | 'upcoming';

export interface InstallmentFin {
  paid: number;
  due: number; // amount + late fee
  remaining: number;
  state: InstallmentState;
  isPartial: boolean;
  daysLate: number;
}

export interface UnitCost {
  purchase: number;
  extra: number;
  linked: number;
  total: number;
}

export interface Derived {
  today: string;
  modelById: Map<string, ScooterModel>;
  unitById: Map<string, ScooterUnit>;
  unitByNumber: Map<string, ScooterUnit>;
  partById: Map<string, Part>;
  customerById: Map<string, Customer>;
  supplierById: Map<string, Supplier>;
  accountById: Map<string, Account>;
  branchById: Map<string, Branch>;
  saleById: Map<string, Sale>;
  purchaseById: Map<string, PurchaseInvoice>;
  paymentById: Map<string, Payment>;
  installmentsBySale: Map<string, Installment[]>;
  paymentsBySale: Map<string, Payment[]>;
  /** Payments that were reversed (the original receipts). */
  reversedIds: Set<string>;
  saleFin: Map<string, SaleFin>;
  instFin: Map<string, InstallmentFin>;
  partQty: Map<string, number>;
  unitCost: Map<string, UnitCost>;
  ledger: LedgerEntry[];
  customerBalance: Map<string, number>;
  /** Advances paid on open bookings, per customer: held for those bookings, not free credit. */
  bookingAdvance: Map<string, number>;
  supplierBalance: Map<string, number>;
  accountBalance: Map<string, number>;
}

const live = <T extends { isDeleted?: boolean }>(rows: T[]) => rows.filter((r) => !r.isDeleted);

/** Plain text order. Dates are ISO strings, so this is date order, and far quicker than localeCompare. */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A sale counts as delivered (revenue, customer owes the total) once it is no longer a booking. */
export const isDelivered = (s: Pick<Sale, 'status'>) => s.status === 'open' || s.status === 'paid' || s.status === 'returned';

/** The day a sale's revenue belongs to: delivery day for a booking, otherwise the sale day. */
export const revenueDate = (s: Pick<Sale, 'date' | 'deliveredAt'>) => s.deliveredAt || s.date;

/** Late fee is charged the day after the grace period ends. */
export function lateFeeDay(dueDate: string, graceDays: number): string {
  const [y, m, d] = dueDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + (graceDays || 0) + 1);
  return todayStr(dt);
}

function paymentEntries(p: Payment, reversal: boolean): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  const book: LedgerBook = p.partyType;
  const swap = (debit: number, credit: number) => (reversal ? { debit: credit, credit: debit } : { debit, credit });
  const base = {
    date: p.date,
    day: dayOf(p.date),
    branchId: p.branchId,
    source: (reversal ? 'reversal' : 'payment') as LedgerSource,
    sourceId: p.id,
    ref: p.receiptNo,
  };
  const desc =
    (reversal ? 'Reversal: ' : '') +
    ({
      down_payment: 'Down payment',
      booking_token: 'Booking advance',
      sale_payment: 'Payment received',
      installment: 'Installment received',
      customer_payment: 'Payment received',
      refund: 'Refund paid',
      trade_in: 'Trade-in (old scooter)',
      credit_applied: 'Credit applied',
      supplier_payment: 'Payment to supplier',
      supplier_refund: 'Refund from supplier',
    }[p.kind] || 'Payment') +
    (p.note ? ` - ${p.note}` : '');

  if (p.kind === 'credit_applied') return out;

  // Party side.
  if (p.partyType === 'customer') {
    const a = p.direction === 'in' ? swap(0, p.amount) : swap(p.amount, 0);
    out.push({ ...base, id: `${p.id}:p`, book, ownerId: p.partyId, ...a, description: desc });
  } else {
    // Supplier: paying them reduces what we owe (debit); a refund from them is a credit.
    const a = p.direction === 'out' ? swap(p.amount, 0) : swap(0, p.amount);
    out.push({ ...base, id: `${p.id}:p`, book, ownerId: p.partyId, ...a, description: desc });
  }

  // Money side.
  (p.splits || []).forEach((s, i) => {
    if (!s.amount) return;
    const a = p.direction === 'in' ? swap(s.amount, 0) : swap(0, s.amount);
    out.push({
      ...base,
      id: `${p.id}:a${i}`,
      book: 'account',
      ownerId: s.accountId,
      ...a,
      description: `${desc}${s.reference ? ` (${s.method} ${s.reference})` : ''}`,
    });
  });
  return out;
}

export function derive(data: ShowroomData, today = todayStr()): Derived {
  const models = live(data.models);
  const units = live(data.units);
  const parts = live(data.parts);
  const customers = live(data.customers);
  const suppliers = live(data.suppliers);
  const accounts = live(data.accounts);
  const branches = live(data.branches);
  const sales = live(data.sales);
  const purchases = live(data.purchase_invoices);
  const installments = live(data.installments);
  const payments = live(data.payments);
  const expenses = live(data.expenses);

  const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
  const modelById = byId(models);
  const unitById = byId(units);
  const partById = byId(parts);
  const customerById = byId(customers);
  const supplierById = byId(suppliers);
  const accountById = byId(accounts);
  const branchById = byId(branches);
  const saleById = byId(sales);
  const purchaseById = byId(purchases);
  const paymentById = byId(payments);

  const unitByNumber = new Map<string, ScooterUnit>();
  for (const u of units) {
    unitByNumber.set(u.chassisNo.toUpperCase(), u);
    unitByNumber.set(u.motorNo.toUpperCase(), u);
  }

  // Reversals.
  const reversedIds = new Set<string>();
  for (const p of payments) if (p.reversalOfId) reversedIds.add(p.reversalOfId);
  const effective = payments.filter((p) => !p.reversalOfId && !reversedIds.has(p.id));

  // Installments by sale.
  const installmentsBySale = new Map<string, Installment[]>();
  for (const i of installments) {
    if (!installmentsBySale.has(i.saleId)) installmentsBySale.set(i.saleId, []);
    installmentsBySale.get(i.saleId)!.push(i);
  }
  for (const list of installmentsBySale.values()) list.sort((a, b) => a.seq - b.seq);

  const paymentsBySale = new Map<string, Payment[]>();
  const allocatedToSale = new Map<string, number>();
  const allocatedToInst = new Map<string, number>();
  for (const p of payments) {
    const saleIds = new Set<string>();
    if (p.saleId) saleIds.add(p.saleId);
    for (const a of p.allocations || []) saleIds.add(a.saleId);
    for (const sid of saleIds) {
      if (!paymentsBySale.has(sid)) paymentsBySale.set(sid, []);
      paymentsBySale.get(sid)!.push(p);
    }
  }
  for (const list of paymentsBySale.values()) list.sort((a, b) => cmp(a.date, b.date));
  for (const p of effective) {
    if (p.partyType !== 'customer' || p.direction !== 'in') continue;
    for (const a of p.allocations || []) {
      allocatedToSale.set(a.saleId, round2((allocatedToSale.get(a.saleId) || 0) + a.amount));
      if (a.installmentId) allocatedToInst.set(a.installmentId, round2((allocatedToInst.get(a.installmentId) || 0) + a.amount));
    }
  }

  // Sale balances.
  const saleFin = new Map<string, SaleFin>();
  for (const s of sales) {
    const lateFees = round2((installmentsBySale.get(s.id) || []).reduce((t, i) => t + (i.lateFee || 0), 0));
    const paid = allocatedToSale.get(s.id) || 0;
    const closed = s.status === 'returned' || s.status === 'cancelled';
    const balance = closed ? 0 : Math.max(0, round2(s.total + lateFees - paid));
    let status: SaleStatus = s.status;
    if (s.status === 'open' || s.status === 'paid') status = balance <= 0.5 ? 'paid' : 'open';
    saleFin.set(s.id, { total: s.total, lateFees, paid, balance, status });
  }

  // Installment remainders.
  const instFin = new Map<string, InstallmentFin>();
  for (const i of installments) {
    const sale = saleById.get(i.saleId);
    const paid = allocatedToInst.get(i.id) || 0;
    const due = round2(i.amount + (i.lateFee || 0));
    const closed = !sale || sale.status === 'returned' || sale.status === 'cancelled';
    const remaining = closed ? 0 : Math.max(0, round2(due - paid));
    let state: InstallmentState = 'upcoming';
    if (remaining <= 0.5) state = 'paid';
    else if (i.dueDate < today) state = 'overdue';
    else if (i.dueDate === today) state = 'due_today';
    const daysLate =
      state === 'overdue' ? Math.round((new Date(today).getTime() - new Date(i.dueDate).getTime()) / 86400000) : 0;
    instFin.set(i.id, { paid, due, remaining, state, isPartial: paid > 0 && remaining > 0.5, daysLate });
  }

  // Part quantities.
  const partQty = new Map<string, number>();
  const addQty = (id: string | undefined, q: number) => {
    if (!id) return;
    partQty.set(id, round2((partQty.get(id) || 0) + q));
  };
  for (const p of parts) addQty(p.id, p.openingQty || 0);
  for (const inv of purchases) {
    if (inv.status !== 'posted') continue;
    for (const l of inv.lines || []) if (l.kind === 'part') addQty(l.partId, l.qty);
  }
  for (const r of live(data.purchase_returns)) for (const l of r.partLines || []) addQty(l.partId, -l.qty);
  for (const s of sales) {
    if (s.status !== 'open' && s.status !== 'paid') continue;
    for (const l of s.lines || []) if (l.kind === 'part' || l.kind === 'free') addQty(l.partId, -l.qty);
  }
  for (const a of live(data.part_adjustments)) addQty(a.partId, a.qtyChange);

  // Unit costs (purchase + share of extra costs + expenses linked to the unit).
  const linked = new Map<string, number>();
  for (const e of expenses) if (e.unitId) linked.set(e.unitId, round2((linked.get(e.unitId) || 0) + e.amount));
  const unitCost = new Map<string, UnitCost>();
  for (const u of units) {
    const l = linked.get(u.id) || 0;
    unitCost.set(u.id, {
      purchase: u.purchaseCost || 0,
      extra: u.extraCost || 0,
      linked: l,
      total: round2((u.purchaseCost || 0) + (u.extraCost || 0) + l),
    });
  }

  // Ledger.
  const ledger: LedgerEntry[] = [];
  const push = (e: Omit<LedgerEntry, 'day'> & { day?: string }) => {
    if (!e.debit && !e.credit) return;
    // Every entry is a fresh object made for this call, so the day is filled in place (no copy).
    if (e.day === undefined) e.day = dayOf(e.date);
    ledger.push(e as LedgerEntry);
  };
  for (const c of customers) {
    const ob = c.openingBalance || 0;
    if (ob) {
      push({
        id: `${c.id}:ob`, date: c.createdAt, branchId: c.branchId, book: 'customer', ownerId: c.id,
        debit: ob > 0 ? ob : 0, credit: ob < 0 ? -ob : 0, source: 'opening', sourceId: c.id, ref: 'Opening', description: 'Opening balance',
      });
    }
  }
  for (const s of suppliers) {
    const ob = s.openingBalance || 0;
    if (ob) {
      push({
        id: `${s.id}:ob`, date: s.createdAt, book: 'supplier', ownerId: s.id,
        debit: ob < 0 ? -ob : 0, credit: ob > 0 ? ob : 0, source: 'opening', sourceId: s.id, ref: 'Opening', description: 'Opening balance',
      });
    }
  }
  for (const a of accounts) {
    const ob = a.openingBalance || 0;
    if (ob) {
      push({
        id: `${a.id}:ob`, date: a.createdAt, branchId: a.branchId, book: 'account', ownerId: a.id,
        debit: ob > 0 ? ob : 0, credit: ob < 0 ? -ob : 0, source: 'opening', sourceId: a.id, ref: 'Opening', description: 'Opening balance',
      });
    }
  }
  for (const s of sales) {
    if (isDelivered(s)) {
      push({
        id: `${s.id}:sale`, date: revenueDate(s), branchId: s.branchId, book: 'customer', ownerId: s.customerId,
        debit: s.total, credit: 0, source: 'sale', sourceId: s.id, ref: s.number,
        description: saleDescription(s, modelById, unitById),
      });
    }
    if (s.status === 'returned' && s.returnInfo) {
      push({
        id: `${s.id}:ret`, date: s.returnInfo.date, branchId: s.branchId, book: 'customer', ownerId: s.customerId,
        debit: 0, credit: s.total, source: 'sale_return', sourceId: s.id, ref: s.number, description: 'Sale returned',
      });
      if (s.returnInfo.deduction > 0) {
        push({
          id: `${s.id}:ded`, date: s.returnInfo.date, branchId: s.branchId, book: 'customer', ownerId: s.customerId,
          debit: s.returnInfo.deduction, credit: 0, source: 'return_deduction', sourceId: s.id, ref: s.number,
          description: 'Deduction on return',
        });
      }
    }
    if (s.status === 'cancelled' && s.cancelInfo && s.cancelInfo.forfeit > 0) {
      push({
        id: `${s.id}:forfeit`, date: s.cancelInfo.date, branchId: s.branchId, book: 'customer', ownerId: s.customerId,
        debit: s.cancelInfo.forfeit, credit: 0, source: 'booking_forfeit', sourceId: s.id, ref: s.number,
        description: 'Booking cancelled: advance kept',
      });
    }
  }
  for (const i of installments) {
    if (!i.lateFee) continue;
    const s = saleById.get(i.saleId);
    if (!s) continue;
    push({
      id: `${i.id}:lf`, date: i.lateFeeAssessedAt || i.dueDate, branchId: s.branchId, book: 'customer', ownerId: s.customerId,
      debit: i.lateFee, credit: 0, source: 'late_fee', sourceId: i.id, ref: s.number,
      description: `Late fee, installment ${i.seq}`,
    });
  }
  for (const p of payments) {
    for (const e of paymentEntries(p, !!p.reversalOfId)) push(e);
  }
  for (const inv of purchases) {
    if (inv.status !== 'posted') continue;
    push({
      id: `${inv.id}:pi`, date: inv.date, branchId: inv.branchId, book: 'supplier', ownerId: inv.supplierId,
      debit: 0, credit: inv.total, source: 'purchase', sourceId: inv.id, ref: inv.number,
      description: `Purchase invoice${inv.supplierInvoiceNo ? ` ${inv.supplierInvoiceNo}` : ''}`,
    });
    if (inv.extraCostsPaidTo === 'separately' && inv.extraCostTotal > 0 && inv.extraCostsAccountId) {
      push({
        id: `${inv.id}:extra`, date: inv.date, branchId: inv.branchId, book: 'account', ownerId: inv.extraCostsAccountId,
        debit: 0, credit: inv.extraCostTotal, source: 'purchase_extra', sourceId: inv.id, ref: inv.number,
        description: `Extra costs on ${inv.number} (${inv.extraCosts.map((x) => x.label).join(', ')})`,
      });
    }
  }
  for (const r of live(data.purchase_returns)) {
    push({
      id: `${r.id}:pr`, date: r.date, branchId: r.branchId, book: 'supplier', ownerId: r.supplierId,
      debit: r.amount, credit: 0, source: 'purchase_return', sourceId: r.id, ref: r.number,
      description: `Purchase return${r.reason ? `: ${r.reason}` : ''}`,
    });
  }
  for (const e of expenses) {
    push({
      id: `${e.id}:exp`, date: e.date, branchId: e.branchId, book: 'account', ownerId: e.accountId,
      debit: 0, credit: e.amount, source: 'expense', sourceId: e.id, ref: e.number,
      description: `${e.category}${e.note ? `: ${e.note}` : ''}`,
    });
  }
  ledger.sort((a, b) => (a.day === b.day ? cmp(a.date, b.date) : cmp(a.day, b.day)));

  const customerBalance = new Map<string, number>();
  const supplierBalance = new Map<string, number>();
  const accountBalance = new Map<string, number>();
  for (const e of ledger) {
    if (e.book === 'customer') customerBalance.set(e.ownerId, round2((customerBalance.get(e.ownerId) || 0) + e.debit - e.credit));
    else if (e.book === 'supplier') supplierBalance.set(e.ownerId, round2((supplierBalance.get(e.ownerId) || 0) + e.credit - e.debit));
    else accountBalance.set(e.ownerId, round2((accountBalance.get(e.ownerId) || 0) + e.debit - e.credit));
  }

  const bookingAdvance = new Map<string, number>();
  for (const s of sales) {
    if (s.status !== 'booked') continue;
    const paid = saleFin.get(s.id)?.paid || 0;
    if (paid > 0) bookingAdvance.set(s.customerId, round2((bookingAdvance.get(s.customerId) || 0) + paid));
  }

  return {
    today,
    modelById,
    unitById,
    unitByNumber,
    partById,
    customerById,
    supplierById,
    accountById,
    branchById,
    saleById,
    purchaseById,
    paymentById,
    installmentsBySale,
    paymentsBySale,
    reversedIds,
    saleFin,
    instFin,
    partQty,
    unitCost,
    ledger,
    customerBalance,
    bookingAdvance,
    supplierBalance,
    accountBalance,
  };
}

function saleDescription(s: Sale, models: Map<string, ScooterModel>, units: Map<string, ScooterUnit>): string {
  const unitLine = s.lines.find((l) => l.kind === 'unit');
  if (unitLine) {
    const u = unitLine.unitId ? units.get(unitLine.unitId) : undefined;
    const m = models.get(unitLine.modelId || u?.modelId || '');
    return `Sale: ${m ? `${m.brand} ${m.name}` : unitLine.description}${u ? ` (${u.chassisNo})` : ''}`;
  }
  return `Sale: ${s.lines.map((l) => l.description).slice(0, 3).join(', ')}`;
}

/** Status to show for a unit: a sold unit is "balance due" or "paid" from its sale's balance. */
export function unitStatusOf(u: ScooterUnit, d: Pick<Derived, 'saleFin'>): UnitStatus {
  if ((u.status === 'sold_due' || u.status === 'sold_paid') && u.saleId) {
    const fin = d.saleFin.get(u.saleId);
    if (fin) return fin.balance > 0.5 ? 'sold_due' : 'sold_paid';
  }
  return u.status;
}

/** Running balance for one ledger book, oldest first. */
export function withRunningBalance(entries: LedgerEntry[], book: LedgerBook): Array<LedgerEntry & { balance: number }> {
  let bal = 0;
  return entries.map((e) => {
    bal = round2(bal + (book === 'supplier' ? e.credit - e.debit : e.debit - e.credit));
    return { ...e, balance: bal };
  });
}

/**
 * The customer's free credit (overpayment, refunds due, returns), or 0. Advances paid on open
 * bookings are not counted: they stay with their booking until it is delivered or cancelled.
 */
export function customerCredit(d: Pick<Derived, 'customerBalance' | 'bookingAdvance'>, customerId: string): number {
  const bal = d.customerBalance.get(customerId) || 0;
  const free = -bal - (d.bookingAdvance.get(customerId) || 0);
  return free > 0.5 ? round2(free) : 0;
}

export const UNIT_STATUS_LABEL: Record<UnitStatus, string> = {
  in_stock: 'In stock',
  booked: 'Booked',
  sold_due: 'Sold (balance due)',
  sold_paid: 'Sold (paid)',
  returned: 'Returned to supplier',
};

export const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  booked: 'Booked',
  open: 'Balance due',
  paid: 'Paid',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export const PAYMENT_MODE_LABEL = {
  full: 'Full payment',
  partial: 'Partial payment',
  installment: 'Installment plan',
  booking: 'Booking (advance)',
} as const;

export const PAYMENT_METHOD_LABEL = {
  cash: 'Cash',
  bank: 'Bank transfer',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  cheque: 'Cheque',
} as const;
