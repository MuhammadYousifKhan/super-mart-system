/**
 * Everything worked out from the documents instead of being stored: balances, ledgers, part
 * quantities, sale balances and installment remainders.
 *
 * It is kept up to date change by change: saving a receipt touches only that customer's balance,
 * that sale and that installment, not the whole history. So saving stays instant however many
 * years of data there are. `derive` works everything out from nothing (when the app opens);
 * `deriveNext` applies the rows that just changed. Both give exactly the same result
 * (scripts/bench/check.ts proves it against the original full calculation).
 *
 * To keep opening the app quick and memory low, some figures are only made when a screen asks:
 * - the ledger lines of a customer, supplier or account (`ledgerOf`); balances are always kept;
 * - installment figures (`instFin`) and scooter costs (`unitCost`).
 */
import type {
  Account,
  Branch,
  Customer,
  Expense,
  Installment,
  Part,
  PartAdjustment,
  Payment,
  PurchaseInvoice,
  PurchaseReturn,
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
  /** Order among entries with the same date and time (the order the documents were saved in). */
  o: number;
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

/** Figures looked up by id, made the first time they are asked for. */
export interface Lookup<T> {
  get(id: string): T | undefined;
}

class LazyLookup<T> implements Lookup<T> {
  private cache = new Map<string, T>();
  constructor(private make: (id: string) => T | undefined) {}
  get(id: string): T | undefined {
    const hit = this.cache.get(id);
    if (hit !== undefined) return hit;
    const v = this.make(id);
    if (v !== undefined) this.cache.set(id, v);
    return v;
  }
  forget(id: string) {
    this.cache.delete(id);
  }
}

/** Position of a row in its table (id -> index). Positions never change once given. */
export type Positions = (table: string) => Map<string, number>;

type AnyRow = { id: string; isDeleted?: boolean } & Record<string, unknown>;

/** One row that was added or replaced. */
export interface RowDelta {
  table: string;
  /** The row it replaced, if any. */
  old?: AnyRow;
  row: AnyRow;
  /** Position of the row in its table. */
  seq: number;
}

/** Working figures kept between changes. Not for screens. */
interface Engine {
  positions: Positions;
  /** How many reversals point at each receipt. */
  revCount: Map<string, number>;
  allocSale: Map<string, number>;
  allocInst: Map<string, number>;
  /** Expenses linked to each scooter. */
  linked: Map<string, number>;
  /** What each open booking adds to its customer's booking advance. */
  advance: Map<string, { customerId: string; amount: number }>;
  /** The late-fee ledger line of each installment that has one. */
  lateFeeEntry: Map<string, LedgerEntry>;
  /** Documents by the supplier or account whose ledger they are on (for making a ledger when asked). */
  purchasesBySupplier: Map<string, PurchaseInvoice[]>;
  returnsBySupplier: Map<string, PurchaseReturn[]>;
  purchasesByAccount: Map<string, PurchaseInvoice[]>;
  paymentsByAccount: Map<string, Payment[]>;
  expensesByAccount: Map<string, Expense[]>;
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
  installmentById: Map<string, Installment>;
  installmentsBySale: Map<string, Installment[]>;
  paymentsBySale: Map<string, Payment[]>;
  /** A customer's sales and bookings, in the order they were saved. */
  salesByCustomer: Map<string, Sale[]>;
  /** The sales and bookings a scooter appears on, in the order they were saved. */
  salesByUnit: Map<string, Sale[]>;
  /** Sales and bookings by the day their revenue belongs to (see revenueDate), in the order they were saved. */
  salesByRevenueDay: Map<string, Sale[]>;
  /** Receipts and vouchers by day (local YYYY-MM-DD), in the order they were saved. */
  paymentsByDay: Map<string, Payment[]>;
  /** Receipts and vouchers of each customer or supplier, in the order they were saved. */
  paymentsByParty: Map<string, Payment[]>;
  /** Payments that were reversed (the original receipts). */
  reversedIds: Set<string>;
  saleFin: Map<string, SaleFin>;
  instFin: Lookup<InstallmentFin>;
  /** Installments with something still to pay. Far fewer than all installments ever made. */
  openInstallments: Map<string, Installment>;
  /** Sales and bookings with a balance still to pay. */
  openSales: Map<string, Sale>;
  partQty: Map<string, number>;
  unitCost: Lookup<UnitCost>;
  /** Ledger lines made so far, per book and owner. Read with `ledgerOf`, which makes them when needed. */
  ledgers: Record<LedgerBook, Map<string, LedgerEntry[]>>;
  customerBalance: Map<string, number>;
  /** Advances paid on open bookings, per customer: held for those bookings, not free credit. */
  bookingAdvance: Map<string, number>;
  supplierBalance: Map<string, number>;
  accountBalance: Map<string, number>;
  /** Highest document number used so far, per table and prefix. Read with `nextDocNumber`. */
  docMax: Map<string, number>;
  engine: Engine;
}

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

// ------------------------------------------------------------------
// Ledgers
// ------------------------------------------------------------------

/** The order documents of different kinds take when they share a date and time. */
const RANK = { customerOpening: 0, supplierOpening: 1, accountOpening: 2, sale: 3, lateFee: 4, payment: 5, purchase: 6, purchaseReturn: 7, expense: 8 };
const order = (rank: number, seq: number, sub = 0) => rank * 2 ** 44 + seq * 1024 + sub;

/** Ledger order: day, then time, then the order the documents were saved in. */
export function cmpEntry(a: LedgerEntry, b: LedgerEntry): number {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.o - b.o;
}

/** Ledger lines of one customer, supplier or account, oldest first. Do not change the list. */
export function ledgerOf(d: Derived, book: LedgerBook, ownerId: string): LedgerEntry[] {
  return d.ledgers[book].get(ownerId) || makeLedger(d, book, ownerId);
}

/** Every ledger line of a book (all customers, all suppliers or all accounts), oldest first. */
export function ledgerOfBook(d: Derived, book: LedgerBook): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  for (const owner of balanceMap(d, book).keys()) for (const e of ledgerOf(d, book, owner)) out.push(e);
  return out.sort(cmpEntry);
}

/** Where a day range starts and ends in a ledger list (oldest first): [first in range, first after it). */
export function dayBounds(list: LedgerEntry[], from?: string, to?: string): [number, number] {
  const firstAtOrAfter = (day: string, inclusive: boolean) => {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (inclusive ? list[mid].day < day : list[mid].day <= day) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return [from ? firstAtOrAfter(from, true) : 0, to ? firstAtOrAfter(to, false) : list.length];
}

function balanceMap(d: Pick<Derived, 'customerBalance' | 'supplierBalance' | 'accountBalance'>, book: LedgerBook) {
  return book === 'customer' ? d.customerBalance : book === 'supplier' ? d.supplierBalance : d.accountBalance;
}

/** Adds a line's amount to its owner's balance (or takes it off, sign -1). */
function post(d: Derived, book: LedgerBook, ownerId: string, debit: number, credit: number, sign: number) {
  if (!debit && !credit) return;
  const map = balanceMap(d, book);
  const amount = book === 'supplier' ? credit - debit : debit - credit;
  map.set(ownerId, round2((map.get(ownerId) || 0) + sign * amount));
}

/*
 * Lists are never changed in place after the first build: a change makes a new list. A screen
 * that remembers a list (a sale's receipts, a customer's ledger) then sees that it changed.
 */

/** Adds a line: to the balance always, and to the owner's ledger when that ledger has been made. */
function addEntry(d: Derived, e: LedgerEntry) {
  if (!e.debit && !e.credit) return;
  post(d, e.book, e.ownerId, e.debit, e.credit, 1);
  const lists = d.ledgers[e.book];
  const list = lists.get(e.ownerId);
  if (!list) return;
  let lo = list.length;
  if (lo && cmpEntry(list[lo - 1], e) > 0) {
    lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmpEntry(list[mid], e) <= 0) lo = mid + 1;
      else hi = mid;
    }
  }
  lists.set(e.ownerId, [...list.slice(0, lo), e, ...list.slice(lo)]);
}

/** Takes a line out (found by its date, order and id; `e` is the same line made again from the old row). */
function dropEntry(d: Derived, e: LedgerEntry) {
  if (!e.debit && !e.credit) return;
  post(d, e.book, e.ownerId, e.debit, e.credit, -1);
  const lists = d.ledgers[e.book];
  const list = lists.get(e.ownerId);
  if (!list) return;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cmpEntry(list[mid], e) < 0) lo = mid + 1;
    else hi = mid;
  }
  let at = lo < list.length && list[lo].id === e.id ? lo : -1;
  if (at < 0) at = list.findIndex((x) => x.id === e.id);
  if (at < 0) return;
  lists.set(e.ownerId, [...list.slice(0, at), ...list.slice(at + 1)]);
}

function line(
  id: string,
  date: string,
  branchId: string | undefined,
  book: LedgerBook,
  ownerId: string,
  debit: number,
  credit: number,
  source: LedgerSource,
  sourceId: string,
  ref: string,
  description: string,
  o: number
): LedgerEntry {
  return { id, date, day: dayOf(date), branchId, book, ownerId, debit, credit, source, sourceId, ref, description, o };
}

/*
 * Each document's ledger lines are written twice below: once as full lines (`...Lines`, for a
 * ledger on screen and for changes), and once as amounts only (`post...`, for opening the app,
 * where only balances are needed). scripts/bench/check.ts proves the two always agree.
 */

type Opening = { id: string; createdAt: string; openingBalance?: number; branchId?: string };

/** Supplier: a positive opening balance is money we owe (credit). Others: money owed to us or held (debit). */
function openingSides(book: LedgerBook, ob: number): [number, number] {
  const owedToUs = book === 'supplier' ? ob < 0 : ob > 0;
  return owedToUs ? [Math.abs(ob), 0] : [0, Math.abs(ob)];
}

function openingLines(row: Opening, book: LedgerBook, rank: number, seq: number): LedgerEntry[] {
  const ob = row.openingBalance || 0;
  if (!ob) return [];
  const [debit, credit] = openingSides(book, ob);
  return [line(`${row.id}:ob`, row.createdAt, book === 'supplier' ? undefined : row.branchId, book, row.id, debit, credit, 'opening', row.id, 'Opening', 'Opening balance', order(rank, seq))];
}

function postOpening(d: Derived, row: Opening, book: LedgerBook) {
  const ob = row.openingBalance || 0;
  if (!ob) return;
  const [debit, credit] = openingSides(book, ob);
  post(d, book, row.id, debit, credit, 1);
}

const PAYMENT_LABEL: Record<string, string> = {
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
};

/** Customer: money in is a credit. Supplier: paying them (out) is a debit. A reversal swaps the sides. */
const partyDebit = (p: Payment) => (p.partyType === 'customer' ? p.direction !== 'in' : p.direction === 'out') !== !!p.reversalOfId;
/** Money in is a debit of the cash, bank or wallet account. A reversal swaps the sides. */
const moneyDebit = (p: Payment) => (p.direction === 'in') !== !!p.reversalOfId;

/** The lines of a payment: `only` limits them to one side (party, or one account) when making one ledger. */
function paymentLines(p: Payment, seq: number, only?: { book: LedgerBook; ownerId: string }): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  if (p.kind === 'credit_applied') return out;
  const reversal = !!p.reversalOfId;
  const source: LedgerSource = reversal ? 'reversal' : 'payment';
  const label = PAYMENT_LABEL[p.kind] || 'Payment';
  const desc = reversal || p.note ? (reversal ? 'Reversal: ' : '') + label + (p.note ? ` - ${p.note}` : '') : label;
  const day = dayOf(p.date);
  if (!only || (only.book === p.partyType && only.ownerId === p.partyId)) {
    const dr = partyDebit(p);
    out.push({
      id: `${p.id}:p`, date: p.date, day, branchId: p.branchId, book: p.partyType, ownerId: p.partyId,
      debit: dr ? p.amount : 0, credit: dr ? 0 : p.amount, source, sourceId: p.id, ref: p.receiptNo, description: desc,
      o: order(RANK.payment, seq, 0),
    });
  }
  const splits = p.splits || [];
  const dr = moneyDebit(p);
  for (let i = 0; i < splits.length; i++) {
    const s = splits[i];
    if (!s.amount || (only && (only.book !== 'account' || only.ownerId !== s.accountId))) continue;
    out.push({
      id: `${p.id}:a${i}`, date: p.date, day, branchId: p.branchId, book: 'account', ownerId: s.accountId,
      debit: dr ? s.amount : 0, credit: dr ? 0 : s.amount, source, sourceId: p.id, ref: p.receiptNo,
      description: s.reference ? `${desc} (${s.method} ${s.reference})` : desc, o: order(RANK.payment, seq, i + 1),
    });
  }
  return out;
}

function postPayment(d: Derived, p: Payment) {
  if (p.kind === 'credit_applied') return;
  const dr = partyDebit(p);
  post(d, p.partyType, p.partyId, dr ? p.amount : 0, dr ? 0 : p.amount, 1);
  const money = moneyDebit(p);
  for (const s of p.splits || []) if (s.amount) post(d, 'account', s.accountId, money ? s.amount : 0, money ? 0 : s.amount, 1);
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

/** `describe` false: the description is left empty (for taking a line out, which only needs its place). */
function saleLines(d: Derived, s: Sale, seq: number, describe = true): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  if (isDelivered(s)) {
    const description = describe ? saleDescription(s, d.modelById, d.unitById) : '';
    out.push(line(`${s.id}:sale`, revenueDate(s), s.branchId, 'customer', s.customerId, s.total, 0, 'sale', s.id, s.number, description, order(RANK.sale, seq, 0)));
  }
  if (s.status === 'returned' && s.returnInfo) {
    const date = s.returnInfo.date;
    out.push(line(`${s.id}:ret`, date, s.branchId, 'customer', s.customerId, 0, s.total, 'sale_return', s.id, s.number, 'Sale returned', order(RANK.sale, seq, 1)));
    if (s.returnInfo.deduction > 0) {
      out.push(line(`${s.id}:ded`, date, s.branchId, 'customer', s.customerId, s.returnInfo.deduction, 0, 'return_deduction', s.id, s.number, 'Deduction on return', order(RANK.sale, seq, 2)));
    }
  }
  if (s.status === 'cancelled' && s.cancelInfo && s.cancelInfo.forfeit > 0) {
    out.push(line(`${s.id}:forfeit`, s.cancelInfo.date, s.branchId, 'customer', s.customerId, s.cancelInfo.forfeit, 0, 'booking_forfeit', s.id, s.number, 'Booking cancelled: advance kept', order(RANK.sale, seq, 3)));
  }
  return out;
}

function postSale(d: Derived, s: Sale) {
  if (isDelivered(s)) post(d, 'customer', s.customerId, s.total, 0, 1);
  if (s.status === 'returned' && s.returnInfo) {
    post(d, 'customer', s.customerId, 0, s.total, 1);
    if (s.returnInfo.deduction > 0) post(d, 'customer', s.customerId, s.returnInfo.deduction, 0, 1);
  }
  if (s.status === 'cancelled' && s.cancelInfo && s.cancelInfo.forfeit > 0) post(d, 'customer', s.customerId, s.cancelInfo.forfeit, 0, 1);
}

const extraCostsSeparate = (inv: PurchaseInvoice) => inv.extraCostsPaidTo === 'separately' && inv.extraCostTotal > 0 && !!inv.extraCostsAccountId;

function purchaseLines(inv: PurchaseInvoice, seq: number): LedgerEntry[] {
  if (inv.status !== 'posted') return [];
  const out = [line(`${inv.id}:pi`, inv.date, inv.branchId, 'supplier', inv.supplierId, 0, inv.total, 'purchase', inv.id, inv.number, `Purchase invoice${inv.supplierInvoiceNo ? ` ${inv.supplierInvoiceNo}` : ''}`, order(RANK.purchase, seq, 0))];
  if (extraCostsSeparate(inv)) {
    const labels = (inv.extraCosts || []).map((x) => x.label).join(', ');
    out.push(line(`${inv.id}:extra`, inv.date, inv.branchId, 'account', inv.extraCostsAccountId!, 0, inv.extraCostTotal, 'purchase_extra', inv.id, inv.number, `Extra costs on ${inv.number} (${labels})`, order(RANK.purchase, seq, 1)));
  }
  return out;
}

function postPurchase(d: Derived, inv: PurchaseInvoice) {
  if (inv.status !== 'posted') return;
  post(d, 'supplier', inv.supplierId, 0, inv.total, 1);
  if (extraCostsSeparate(inv)) post(d, 'account', inv.extraCostsAccountId!, 0, inv.extraCostTotal, 1);
}

const returnLines = (r: PurchaseReturn, seq: number) => [
  line(`${r.id}:pr`, r.date, r.branchId, 'supplier', r.supplierId, r.amount, 0, 'purchase_return', r.id, r.number, `Purchase return${r.reason ? `: ${r.reason}` : ''}`, order(RANK.purchaseReturn, seq)),
];

const expenseLines = (e: Expense, seq: number) => [
  line(`${e.id}:exp`, e.date, e.branchId, 'account', e.accountId, 0, e.amount, 'expense', e.id, e.number, e.note ? `${e.category}: ${e.note}` : `${e.category}`, order(RANK.expense, seq)),
];

/** The lines of a document; `true` when it is a document with lines. */
function docLines(d: Derived, table: string, row: AnyRow, seq: number, describe = true): LedgerEntry[] | undefined {
  switch (table) {
    case 'payments':
      return paymentLines(row as unknown as Payment, seq);
    case 'sales':
      return saleLines(d, row as unknown as Sale, seq, describe);
    case 'expenses':
      return expenseLines(row as unknown as Expense, seq);
    case 'purchase_invoices':
      return purchaseLines(row as unknown as PurchaseInvoice, seq);
    case 'purchase_returns':
      return returnLines(row as unknown as PurchaseReturn, seq);
    case 'customers':
      return openingLines(row as unknown as Customer, 'customer', RANK.customerOpening, seq);
    case 'suppliers':
      return openingLines(row as unknown as Supplier, 'supplier', RANK.supplierOpening, seq);
    case 'accounts':
      return openingLines(row as unknown as Account, 'account', RANK.accountOpening, seq);
  }
  return undefined;
}

function postDoc(d: Derived, table: string, row: AnyRow) {
  switch (table) {
    case 'payments':
      return postPayment(d, row as unknown as Payment);
    case 'sales':
      return postSale(d, row as unknown as Sale);
    case 'expenses': {
      const e = row as unknown as Expense;
      return post(d, 'account', e.accountId, 0, e.amount, 1);
    }
    case 'purchase_invoices':
      return postPurchase(d, row as unknown as PurchaseInvoice);
    case 'purchase_returns': {
      const r = row as unknown as PurchaseReturn;
      return post(d, 'supplier', r.supplierId, r.amount, 0, 1);
    }
    case 'customers':
      return postOpening(d, row as unknown as Customer, 'customer');
    case 'suppliers':
      return postOpening(d, row as unknown as Supplier, 'supplier');
    case 'accounts':
      return postOpening(d, row as unknown as Account, 'account');
  }
}

/** Makes the ledger of one customer, supplier or account from that owner's own documents. */
function makeLedger(d: Derived, book: LedgerBook, ownerId: string): LedgerEntry[] {
  const eng = d.engine;
  const pos = (table: string) => eng.positions(table);
  const out: LedgerEntry[] = [];
  const take = (lines: LedgerEntry[]) => {
    for (const e of lines) if ((e.debit || e.credit) && e.book === book && e.ownerId === ownerId) out.push(e);
  };
  const only = { book, ownerId };
  if (book === 'customer') {
    const c = d.customerById.get(ownerId);
    if (c) take(openingLines(c, 'customer', RANK.customerOpening, pos('customers').get(c.id) ?? 0));
    const salePos = pos('sales');
    for (const s of d.salesByCustomer.get(ownerId) || []) {
      take(saleLines(d, s, salePos.get(s.id) ?? 0));
      for (const i of d.installmentsBySale.get(s.id) || []) {
        const fee = eng.lateFeeEntry.get(i.id);
        if (fee) take([fee]);
      }
    }
  } else if (book === 'supplier') {
    const s = d.supplierById.get(ownerId);
    if (s) take(openingLines(s, 'supplier', RANK.supplierOpening, pos('suppliers').get(s.id) ?? 0));
    const invPos = pos('purchase_invoices');
    for (const inv of eng.purchasesBySupplier.get(ownerId) || []) take(purchaseLines(inv, invPos.get(inv.id) ?? 0));
    const retPos = pos('purchase_returns');
    for (const r of eng.returnsBySupplier.get(ownerId) || []) take(returnLines(r, retPos.get(r.id) ?? 0));
  } else {
    const a = d.accountById.get(ownerId);
    if (a) take(openingLines(a, 'account', RANK.accountOpening, pos('accounts').get(a.id) ?? 0));
    const invPos = pos('purchase_invoices');
    for (const inv of eng.purchasesByAccount.get(ownerId) || []) take(purchaseLines(inv, invPos.get(inv.id) ?? 0));
    const expPos = pos('expenses');
    for (const e of eng.expensesByAccount.get(ownerId) || []) take(expenseLines(e, expPos.get(e.id) ?? 0));
  }
  const payPos = pos('payments');
  const payments = book === 'account' ? eng.paymentsByAccount.get(ownerId) : d.paymentsByParty.get(ownerId);
  for (const p of payments || []) take(paymentLines(p, payPos.get(p.id) ?? 0, only));
  out.sort(cmpEntry);
  d.ledgers[book].set(ownerId, out);
  return out;
}

/**
 * Cash, bank and wallet lines of some accounts from `from` on (to `to`, if given), oldest first,
 * with the balance brought forward. The lines before the range are only added up, not made, and
 * only the days in the range are read: a cash book for one day or month stays quick even when the
 * cash account has years of receipts. `counts` leaves lines out (for a branch filter).
 */
export function accountLinesFrom(
  d: Derived,
  accountIds: string[],
  from: string,
  to: string | undefined,
  counts: (e: { branchId?: string; source: LedgerSource }) => boolean = () => true
): { opening: number; lines: LedgerEntry[] } {
  const eng = d.engine;
  const want = new Set(accountIds);
  const inRange = (day: string) => day >= from && (!to || day <= to);
  let opening = 0;
  const lines: LedgerEntry[] = [];
  const add = (e: LedgerEntry) => {
    if (!want.has(e.ownerId) || (!e.debit && !e.credit) || !counts(e)) return;
    if (e.day < from) opening = round2(opening + e.debit - e.credit);
    else if (inRange(e.day)) lines.push(e);
  };
  // Openings, expenses and purchase extra costs: few, so their lines are made.
  for (const id of accountIds) {
    const a = d.accountById.get(id);
    if (a) for (const e of openingLines(a, 'account', RANK.accountOpening, eng.positions('accounts').get(a.id) ?? 0)) add(e);
    const expPos = eng.positions('expenses');
    for (const x of eng.expensesByAccount.get(id) || []) for (const e of expenseLines(x, expPos.get(x.id) ?? 0)) add(e);
    const invPos = eng.positions('purchase_invoices');
    for (const inv of eng.purchasesByAccount.get(id) || []) for (const e of purchaseLines(inv, invPos.get(inv.id) ?? 0)) add(e);
  }
  // Receipts and vouchers: before the range only added up; in the range made into lines.
  const payPos = eng.positions('payments');
  for (const [day, list] of d.paymentsByDay) {
    if (day < from) {
      for (const p of list) {
        if (p.kind === 'credit_applied') continue;
        const money = moneyDebit(p);
        const source: LedgerSource = p.reversalOfId ? 'reversal' : 'payment';
        for (const sp of p.splits || []) {
          if (!sp.amount || !want.has(sp.accountId) || !counts({ branchId: p.branchId, source })) continue;
          opening = round2(opening + (money ? sp.amount : -sp.amount));
        }
      }
    } else if (inRange(day)) {
      for (const p of list) for (const e of paymentLines(p, payPos.get(p.id) ?? 0)) if (e.book === 'account') add(e);
    }
  }
  lines.sort(cmpEntry);
  return { opening, lines };
}

// ------------------------------------------------------------------
// Document numbers
// ------------------------------------------------------------------

const NUMBER_FIELD: Record<string, string> = {
  sales: 'number',
  payments: 'receiptNo',
  purchase_invoices: 'number',
  purchase_returns: 'number',
  expenses: 'number',
  warranty_claims: 'number',
};

// The prefix of the last number seen: almost every number in a table has the same one (R-, S-).
let lastKey = '';
let lastTable = '';
let lastPrefix = '';

function noteNumber(d: Derived, table: string, v: unknown) {
  if (typeof v !== 'string') return;
  let i = v.length;
  let n = 0;
  let unit = 1;
  while (i > 0) {
    const c = v.charCodeAt(i - 1);
    if (c < 48 || c > 57) break;
    n += (c - 48) * unit;
    unit *= 10;
    i--;
  }
  if (i === v.length) return;
  let key: string;
  if (table === lastTable && i === lastPrefix.length && v.startsWith(lastPrefix)) key = lastKey;
  else {
    lastTable = table;
    lastPrefix = v.slice(0, i);
    key = lastKey = `${table}:${lastPrefix}`;
  }
  if (n > (d.docMax.get(key) || 0)) d.docMax.set(key, n);
}

/** Next document number of a table: S-00001, R-00012 ... (highest used + `ahead`). */
export function nextDocNumber(d: Pick<Derived, 'docMax'>, table: string, prefix: string, ahead = 1): string {
  return `${prefix}${String((d.docMax.get(`${table}:${prefix}`) || 0) + ahead).padStart(5, '0')}`;
}

// ------------------------------------------------------------------
// Applying rows
// ------------------------------------------------------------------

interface Work {
  bulk: boolean;
  positions: Positions;
  /** What has to be worked out again. Not kept when everything is built from nothing. */
  sales: Set<string>;
  insts: Set<string>;
  lateFees: Set<string>;
  units: Set<string>;
  /** Sales whose ledger description may have changed (scooter or model renamed). */
  describe: Set<string>;
  rebuildNumbers: boolean;
}

/** Stands in for the "to do" lists when everything is built from nothing (then everything is done anyway). */
const NOWHERE = { add: () => NOWHERE } as unknown as Set<string>;

function listRemove<T extends { id: string }>(map: Map<string, T[]>, key: string | undefined, id: string) {
  if (!key) return;
  const list = map.get(key);
  if (!list) return;
  const at = list.findIndex((x) => x.id === id);
  if (at < 0) return;
  if (list.length === 1) map.delete(key);
  else map.set(key, [...list.slice(0, at), ...list.slice(at + 1)]);
}

/** Puts `item` in a list kept in the order of the table (position). */
function listPlace<T extends { id: string }>(map: Map<string, T[]>, key: string | undefined, item: T, seq: number, w: Work, table: string) {
  if (!key) return;
  const list = map.get(key);
  if (!list) {
    map.set(key, [item]);
    return;
  }
  if (w.bulk) {
    list.push(item);
    return;
  }
  const positions = w.positions(table);
  let lo = list.length;
  if (lo && (positions.get(list[lo - 1].id) ?? 0) > seq) {
    lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((positions.get(list[mid].id) ?? 0) <= seq) lo = mid + 1;
      else hi = mid;
    }
  }
  map.set(key, [...list.slice(0, lo), item, ...list.slice(lo)]);
}

/** Adds to (or takes out of) a list kept in the order of the table. */
function listSet<T extends { id: string }>(map: Map<string, T[]>, key: string | undefined, item: T, seq: number, w: Work, table: string, add: boolean) {
  if (add) listPlace(map, key, item, seq, w, table);
  else listRemove(map, key, item.id);
}

/** Puts `item` in a list kept in order of `value`, then position in its table. */
function listInsert<T extends { id: string }>(
  map: Map<string, T[]>,
  key: string,
  item: T,
  seq: number,
  w: Work,
  table: string,
  value: (x: T) => string | number
) {
  const list = map.get(key);
  if (!list) {
    map.set(key, [item]);
    return;
  }
  if (w.bulk) {
    list.push(item);
    return;
  }
  const positions = w.positions(table);
  const v = value(item);
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const q = list[mid];
    const qv = value(q);
    const before = qv < v || (qv === v && (positions.get(q.id) ?? 0) <= seq);
    if (before) lo = mid + 1;
    else hi = mid;
  }
  map.set(key, [...list.slice(0, lo), item, ...list.slice(lo)]);
}

const paymentDate = (p: Payment) => p.date;
const installmentSeq = (i: Installment) => i.seq;

function addQty(d: Derived, id: string | undefined, q: number) {
  if (!id) return;
  d.partQty.set(id, round2((d.partQty.get(id) || 0) + q));
}

function addTo(map: Map<string, number>, id: string, amount: number) {
  map.set(id, round2((map.get(id) || 0) + amount));
}

function byIdSet<T extends { id: string }>(map: Map<string, T>, row: T, add: boolean) {
  if (add) map.set(row.id, row);
  else map.delete(row.id);
}

/** A receipt's allocations count towards sales and installments while it is not reversed. */
function allocate(d: Derived, w: Work, p: Payment, sign: number) {
  if (p.partyType !== 'customer' || p.direction !== 'in') return;
  for (const a of p.allocations || []) {
    addTo(d.engine.allocSale, a.saleId, sign * a.amount);
    w.sales.add(a.saleId);
    if (a.installmentId) {
      addTo(d.engine.allocInst, a.installmentId, sign * a.amount);
      w.insts.add(a.installmentId);
    }
  }
}

/** Adds (or takes back) everything one live row contributes. */
function contribute(d: Derived, w: Work, table: string, row: AnyRow, seq: number, add: boolean) {
  const sign = add ? 1 : -1;
  const eng = d.engine;

  // Ledger lines: amounts only when building from nothing, full lines for a change.
  if (w.bulk) postDoc(d, table, row);
  else {
    const lines = docLines(d, table, row, seq, add);
    if (lines) for (const e of lines) (add ? addEntry : dropEntry)(d, e);
  }

  switch (table) {
    case 'payments': {
      const p = row as unknown as Payment;
      byIdSet(d.paymentById, p, add);
      listSet(d.paymentsByDay, dayOf(p.date), p, seq, w, 'payments', add);
      listSet(d.paymentsByParty, p.partyId, p, seq, w, 'payments', add);
      const splits = p.splits || [];
      for (let i = 0; i < splits.length; i++) {
        const acc = splits[i].accountId;
        let seen = false;
        for (let j = 0; j < i; j++) if (splits[j].accountId === acc) seen = true;
        if (!seen) listSet(eng.paymentsByAccount, acc, p, seq, w, 'payments', add);
      }
      // The sales it belongs to: its own and those it pays, each once.
      const allocs = p.allocations || [];
      if (p.saleId) {
        if (add) listInsert(d.paymentsBySale, p.saleId, p, seq, w, 'payments', paymentDate);
        else listRemove(d.paymentsBySale, p.saleId, p.id);
      }
      for (let i = 0; i < allocs.length; i++) {
        const sid = allocs[i].saleId;
        let seen = sid === p.saleId;
        for (let j = 0; j < i && !seen; j++) if (allocs[j].saleId === sid) seen = true;
        if (seen) continue;
        if (add) listInsert(d.paymentsBySale, sid, p, seq, w, 'payments', paymentDate);
        else listRemove(d.paymentsBySale, sid, p.id);
      }
      if (p.reversalOfId) {
        // A reversal switches the original receipt's allocations off (and back on if it goes away).
        const target = p.reversalOfId;
        const before = eng.revCount.get(target) || 0;
        const after = before + sign;
        if (after > 0) eng.revCount.set(target, after);
        else eng.revCount.delete(target);
        if (before > 0 !== after > 0) {
          if (after > 0) d.reversedIds.add(target);
          else d.reversedIds.delete(target);
          const original = d.paymentById.get(target);
          if (original && !original.reversalOfId) allocate(d, w, original, after > 0 ? -1 : 1);
        }
      } else if (!eng.revCount.has(p.id)) allocate(d, w, p, sign);
      break;
    }
    case 'installments': {
      const i = row as unknown as Installment;
      byIdSet(d.installmentById, i, add);
      if (add) listInsert(d.installmentsBySale, i.saleId, i, seq, w, 'installments', installmentSeq);
      else listRemove(d.installmentsBySale, i.saleId, i.id);
      w.insts.add(i.id);
      w.lateFees.add(i.id);
      w.sales.add(i.saleId);
      break;
    }
    case 'sales': {
      const s = row as unknown as Sale;
      byIdSet(d.saleById, s, add);
      listSet(d.salesByCustomer, s.customerId, s, seq, w, 'sales', add);
      listSet(d.salesByRevenueDay, dayOf(revenueDate(s)), s, seq, w, 'sales', add);
      const sold = s.status === 'open' || s.status === 'paid';
      const lines = s.lines || [];
      for (let k = 0; k < lines.length; k++) {
        const l = lines[k];
        if (l.kind === 'unit' && l.unitId) {
          let seen = false;
          for (let j = 0; j < k; j++) if (lines[j].kind === 'unit' && lines[j].unitId === l.unitId) seen = true;
          if (!seen) listSet(d.salesByUnit, l.unitId, s, seq, w, 'sales', add);
        }
        if (sold && (l.kind === 'part' || l.kind === 'free')) addQty(d, l.partId, -sign * l.qty);
      }
      w.sales.add(s.id);
      // Its installments close or reopen with it, and their late-fee lines carry its number and customer.
      if (!w.bulk) {
        for (const i of d.installmentsBySale.get(s.id) || []) {
          w.insts.add(i.id);
          w.lateFees.add(i.id);
        }
      }
      break;
    }
    case 'units': {
      const u = row as unknown as ScooterUnit;
      byIdSet(d.unitById, u, add);
      for (let k = 0; k < 2; k++) {
        const key = String((k ? u.motorNo : u.chassisNo) ?? '').toUpperCase();
        if (add) {
          const held = d.unitByNumber.get(key);
          if (!w.bulk && held && held.id !== u.id) w.rebuildNumbers = true;
          d.unitByNumber.set(key, u);
        } else if (d.unitByNumber.get(key)?.id === u.id) d.unitByNumber.delete(key);
      }
      w.units.add(u.id);
      break;
    }
    case 'expenses': {
      const e = row as unknown as Expense;
      if (e.unitId) {
        addTo(eng.linked, e.unitId, sign * e.amount);
        w.units.add(e.unitId);
      }
      listSet(eng.expensesByAccount, e.accountId, e, seq, w, 'expenses', add);
      break;
    }
    case 'purchase_invoices': {
      const inv = row as unknown as PurchaseInvoice;
      byIdSet(d.purchaseById, inv, add);
      if (inv.status === 'posted') for (const l of inv.lines || []) if (l.kind === 'part') addQty(d, l.partId, sign * l.qty);
      listSet(eng.purchasesBySupplier, inv.supplierId, inv, seq, w, 'purchase_invoices', add);
      if (extraCostsSeparate(inv)) listSet(eng.purchasesByAccount, inv.extraCostsAccountId, inv, seq, w, 'purchase_invoices', add);
      break;
    }
    case 'purchase_returns': {
      const r = row as unknown as PurchaseReturn;
      for (const l of r.partLines || []) addQty(d, l.partId, -sign * l.qty);
      listSet(eng.returnsBySupplier, r.supplierId, r, seq, w, 'purchase_returns', add);
      break;
    }
    case 'customers':
      byIdSet(d.customerById, row as unknown as Customer, add);
      break;
    case 'parts': {
      const p = row as unknown as Part;
      byIdSet(d.partById, p, add);
      addQty(d, p.id, sign * (p.openingQty || 0));
      break;
    }
    case 'part_adjustments': {
      const a = row as unknown as PartAdjustment;
      addQty(d, a.partId, sign * a.qtyChange);
      break;
    }
    case 'suppliers':
      byIdSet(d.supplierById, row as unknown as Supplier, add);
      break;
    case 'accounts':
      byIdSet(d.accountById, row as unknown as Account, add);
      break;
    case 'models':
      byIdSet(d.modelById, row as unknown as ScooterModel, add);
      break;
    case 'branches':
      byIdSet(d.branchById, row as unknown as Branch, add);
      break;
  }
}

const EMPTY_INST: Installment[] = [];

function saleFinOf(d: Derived, s: Sale): SaleFin {
  let fees = 0;
  for (const i of d.installmentsBySale.get(s.id) || EMPTY_INST) fees += i.lateFee || 0;
  const lateFees = round2(fees);
  const paid = d.engine.allocSale.get(s.id) || 0;
  const closed = s.status === 'returned' || s.status === 'cancelled';
  const balance = closed ? 0 : Math.max(0, round2(s.total + lateFees - paid));
  let status: SaleStatus = s.status;
  if (s.status === 'open' || s.status === 'paid') status = balance <= 0.5 ? 'paid' : 'open';
  return { total: s.total, lateFees, paid, balance, status };
}

/** What is still to pay on an installment (0 when its sale is closed). */
function remainingOf(d: Derived, i: Installment): number {
  const sale = d.saleById.get(i.saleId);
  if (!sale || sale.status === 'returned' || sale.status === 'cancelled') return 0;
  return Math.max(0, round2(round2(i.amount + (i.lateFee || 0)) - (d.engine.allocInst.get(i.id) || 0)));
}

function instFinOf(d: Derived, i: Installment): InstallmentFin {
  const today = d.today;
  const paid = d.engine.allocInst.get(i.id) || 0;
  const due = round2(i.amount + (i.lateFee || 0));
  const remaining = remainingOf(d, i);
  let state: InstallmentState = 'upcoming';
  if (remaining <= 0.5) state = 'paid';
  else if (i.dueDate < today) state = 'overdue';
  else if (i.dueDate === today) state = 'due_today';
  const daysLate = state === 'overdue' ? Math.round((new Date(today).getTime() - new Date(i.dueDate).getTime()) / 86400000) : 0;
  return { paid, due, remaining, state, isPartial: paid > 0 && remaining > 0.5, daysLate };
}

function unitCostOf(d: Derived, id: string): UnitCost | undefined {
  const u = d.unitById.get(id);
  if (!u) return undefined;
  const l = d.engine.linked.get(id) || 0;
  return { purchase: u.purchaseCost || 0, extra: u.extraCost || 0, linked: l, total: round2((u.purchaseCost || 0) + (u.extraCost || 0) + l) };
}

function setSaleFin(d: Derived, id: string) {
  const eng = d.engine;
  const s = d.saleById.get(id);
  const fin = s ? saleFinOf(d, s) : undefined;
  if (fin) d.saleFin.set(id, fin);
  else d.saleFin.delete(id);
  if (s && fin && fin.balance > 0.5) d.openSales.set(id, s);
  else d.openSales.delete(id);

  // Booking advance held for the customer.
  const was = eng.advance.get(id);
  const now = s && fin && s.status === 'booked' && fin.paid > 0 ? { customerId: s.customerId, amount: fin.paid } : undefined;
  if (was && (!now || was.customerId !== now.customerId || was.amount !== now.amount)) {
    const left = round2((d.bookingAdvance.get(was.customerId) || 0) - was.amount);
    if (left > 0.004) d.bookingAdvance.set(was.customerId, left);
    else d.bookingAdvance.delete(was.customerId);
    eng.advance.delete(id);
  }
  if (now && !eng.advance.has(id)) {
    addTo(d.bookingAdvance, now.customerId, now.amount);
    eng.advance.set(id, now);
  }
}

/** Keeps the list of installments still to pay up to date (their figures are made when asked). */
function setOpen(d: Derived, id: string) {
  const i = d.installmentById.get(id);
  if (i && remainingOf(d, i) > 0.5) d.openInstallments.set(id, i);
  else d.openInstallments.delete(id);
}

/** The late-fee line of an installment, if it has one. */
function setLateFee(d: Derived, w: Work, i: Installment | undefined, id: string, seq: number) {
  const eng = d.engine;
  const was = eng.lateFeeEntry.get(id);
  if (was) {
    dropEntry(d, was);
    eng.lateFeeEntry.delete(id);
  }
  const s = i && i.lateFee ? d.saleById.get(i.saleId) : undefined;
  if (!i || !s) return;
  const e = line(`${i.id}:lf`, i.lateFeeAssessedAt || i.dueDate, s.branchId, 'customer', s.customerId, i.lateFee, 0, 'late_fee', i.id, s.number, `Late fee, installment ${i.seq}`, order(RANK.lateFee, seq));
  if (w.bulk) post(d, e.book, e.ownerId, e.debit, e.credit, 1);
  else addEntry(d, e);
  eng.lateFeeEntry.set(id, e);
}

const byDate = <T extends { date: string }>(a: T, b: T) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Works out again what the changed rows touched (everything, when built from nothing). */
function settle(d: Derived, w: Work, data: ShowroomData) {
  if (w.bulk) {
    // Rows were added in table order: one stable sort puts every list in its final order.
    for (const list of d.installmentsBySale.values()) if (list.length > 1) list.sort((a, b) => a.seq - b.seq);
    for (const list of d.paymentsBySale.values()) if (list.length > 1) list.sort(byDate);
    for (let seq = 0; seq < data.installments.length; seq++) {
      const i = data.installments[seq];
      if (!i.isDeleted && i.lateFee) setLateFee(d, w, i, i.id, seq);
    }
    for (const id of d.saleById.keys()) setSaleFin(d, id);
    for (const i of d.installmentById.values()) if (remainingOf(d, i) > 0.5) d.openInstallments.set(i.id, i);
    return;
  }

  const instFin = d.instFin as LazyLookup<InstallmentFin>;
  const unitCost = d.unitCost as LazyLookup<UnitCost>;
  if (w.rebuildNumbers) {
    d.unitByNumber.clear();
    for (const u of data.units) {
      if (u.isDeleted) continue;
      d.unitByNumber.set(String(u.chassisNo ?? '').toUpperCase(), u);
      d.unitByNumber.set(String(u.motorNo ?? '').toUpperCase(), u);
    }
  }
  for (const id of w.units) unitCost.forget(id);
  for (const id of w.sales) setSaleFin(d, id);
  for (const id of w.insts) {
    instFin.forget(id);
    setOpen(d, id);
  }
  if (w.lateFees.size) {
    const positions = w.positions('installments');
    for (const id of w.lateFees) setLateFee(d, w, d.installmentById.get(id), id, positions.get(id) ?? 0);
  }
  for (const id of w.describe) {
    const s = d.saleById.get(id);
    if (!s || !isDelivered(s)) continue;
    const lists = d.ledgers.customer;
    const list = lists.get(s.customerId);
    if (!list) continue;
    const at = list.findIndex((e) => e.id === `${s.id}:sale`);
    if (at < 0) continue;
    const description = saleDescription(s, d.modelById, d.unitById);
    if (list[at].description === description) continue;
    const next = list.slice();
    next[at] = { ...list[at], description };
    lists.set(s.customerId, next);
  }
}

function newWork(bulk: boolean, positions: Positions): Work {
  return bulk
    ? { bulk, positions, sales: NOWHERE, insts: NOWHERE, lateFees: NOWHERE, units: NOWHERE, describe: NOWHERE, rebuildNumbers: false }
    : { bulk, positions, sales: new Set(), insts: new Set(), lateFees: new Set(), units: new Set(), describe: new Set(), rebuildNumbers: false };
}

/** Tables in the order they are read when everything is worked out from nothing. */
const BUILD_ORDER = [
  'branches', 'models', 'units', 'parts', 'part_adjustments', 'customers', 'suppliers', 'accounts',
  'purchase_invoices', 'purchase_returns', 'expenses', 'sales', 'installments', 'payments', 'warranty_claims',
];

/** The on-demand figures, worked out against `d` (its day and its maps). */
function attachLookups(d: Derived) {
  d.instFin = new LazyLookup((id) => {
    const i = d.installmentById.get(id);
    return i ? instFinOf(d, i) : undefined;
  });
  d.unitCost = new LazyLookup((id) => unitCostOf(d, id));
}

function emptyDerived(today: string, positions: Positions): Derived {
  const d: Derived = {
    today,
    modelById: new Map(),
    unitById: new Map(),
    unitByNumber: new Map(),
    partById: new Map(),
    customerById: new Map(),
    supplierById: new Map(),
    accountById: new Map(),
    branchById: new Map(),
    saleById: new Map(),
    purchaseById: new Map(),
    paymentById: new Map(),
    installmentById: new Map(),
    installmentsBySale: new Map(),
    paymentsBySale: new Map(),
    salesByCustomer: new Map(),
    salesByUnit: new Map(),
    salesByRevenueDay: new Map(),
    paymentsByDay: new Map(),
    paymentsByParty: new Map(),
    reversedIds: new Set(),
    saleFin: new Map(),
    instFin: { get: () => undefined },
    openInstallments: new Map(),
    openSales: new Map(),
    partQty: new Map(),
    unitCost: { get: () => undefined },
    ledgers: { customer: new Map(), supplier: new Map(), account: new Map() },
    customerBalance: new Map(),
    bookingAdvance: new Map(),
    supplierBalance: new Map(),
    accountBalance: new Map(),
    docMax: new Map(),
    engine: {
      positions,
      revCount: new Map(),
      allocSale: new Map(),
      allocInst: new Map(),
      linked: new Map(),
      advance: new Map(),
      lateFeeEntry: new Map(),
      purchasesBySupplier: new Map(),
      returnsBySupplier: new Map(),
      purchasesByAccount: new Map(),
      paymentsByAccount: new Map(),
      expensesByAccount: new Map(),
    },
  };
  attachLookups(d);
  return d;
}

/** Builds positions from the tables themselves, when first asked for each table. */
export function positionsFrom(data: ShowroomData): Positions {
  const cache = new Map<string, Map<string, number>>();
  return (table) => {
    let map = cache.get(table);
    if (!map) {
      const rows = ((data as unknown as Record<string, AnyRow[]>)[table] || []) as AnyRow[];
      map = new Map();
      for (let i = 0; i < rows.length; i++) map.set(rows[i].id, i);
      cache.set(table, map);
    }
    return map;
  };
}

/** Works everything out from nothing. `positions` gives where each row sits (made from `data` when not given). */
export function derive(data: ShowroomData, today = todayStr(), positions: Positions = positionsFrom(data)): Derived {
  const d = emptyDerived(today, positions);
  const w = newWork(true, positions);
  for (const table of BUILD_ORDER) {
    const rows = ((data as unknown as Record<string, AnyRow[]>)[table] || []) as AnyRow[];
    const field = NUMBER_FIELD[table];
    for (let seq = 0; seq < rows.length; seq++) {
      const row = rows[seq];
      if (field) noteNumber(d, table, row[field]);
      if (!row.isDeleted) contribute(d, w, table, row, seq, true);
    }
  }
  settle(d, w, data);
  return d;
}

/**
 * The figures after some rows were added or replaced. `prev` is updated in place and a new holder
 * is returned, so screens see that something changed. `data` and `positions` already hold the new rows.
 */
export function deriveNext(prev: Derived, data: ShowroomData, deltas: RowDelta[], positions: Positions): Derived {
  const d: Derived = { ...prev };
  d.engine.positions = positions;
  const w = newWork(false, positions);
  for (const { table, old, row, seq } of deltas) {
    const was = old && !old.isDeleted ? old : undefined;
    const now = row.isDeleted ? undefined : row;
    const field = NUMBER_FIELD[table];
    if (field) noteNumber(d, table, row[field]);

    if (table === 'units') {
      const a = was as unknown as ScooterUnit | undefined;
      const b = now as unknown as ScooterUnit | undefined;
      if (a && (!b || a.chassisNo !== b.chassisNo || a.motorNo !== b.motorNo)) w.rebuildNumbers = true;
      if (!a || !b || a.chassisNo !== b.chassisNo || a.modelId !== b.modelId) {
        for (const s of d.salesByUnit.get(row.id) || []) w.describe.add(s.id);
      }
    } else if (table === 'models') {
      const a = was as unknown as ScooterModel | undefined;
      const b = now as unknown as ScooterModel | undefined;
      if (!a || !b || a.brand !== b.brand || a.name !== b.name) {
        // Rare (a model is renamed): find the sales that name it.
        for (const s of data.sales) {
          if (s.isDeleted) continue;
          const l = s.lines.find((x) => x.kind === 'unit');
          if (!l) continue;
          const u = l.unitId ? d.unitById.get(l.unitId) : undefined;
          if ((l.modelId || u?.modelId) === row.id) w.describe.add(s.id);
        }
      }
    }

    if (was) contribute(d, w, table, was, seq, false);
    if (now) contribute(d, w, table, now, seq, true);
  }
  settle(d, w, data);
  return d;
}

/** The same figures on another day: installments still to pay can become due or overdue. */
export function deriveForDay(prev: Derived, today: string): Derived {
  if (prev.today === today) return prev;
  const d: Derived = { ...prev, today };
  attachLookups(d);
  return d;
}

/** The lists of a by-day index whose day is inside the range (YYYY-MM-DD, inclusive; either end may be left out). */
export function daysOf<T>(byDay: Map<string, T[]>, from?: string, to?: string): T[][] {
  const out: T[][] = [];
  if (from && to && from === to) {
    const list = byDay.get(from);
    if (list) out.push(list);
    return out;
  }
  // One entry per day of history (a few thousand at most): quick to go through.
  for (const [day, list] of byDay) if (day && (!from || day >= from) && (!to || day <= to)) out.push(list);
  return out;
}

/** Late fees charged so far (one ledger line per installment), in no particular order. */
export function lateFeeLines(d: Pick<Derived, 'engine'>): Iterable<LedgerEntry> {
  return d.engine.lateFeeEntry.values();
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
