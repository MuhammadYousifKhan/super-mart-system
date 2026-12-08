/**
 * Proves the quick balance code gives the same answers as the original full calculation.
 * Thousands of random changes (sales, receipts, reversals, returns, edits, deletions) are applied
 * one batch at a time; after each batch every figure is compared with the reference.
 * Run with: npm run bench:check
 */
import { generate } from './gen';
import { derive as reference, type Derived as ReferenceDerived } from './referenceDerive';
import * as before from './referenceReports';
import * as after from '@/lib/showroom/reports';
import { derive, deriveForDay, ledgerOf, nextDocNumber, type Derived } from '@/lib/showroom/derive';

const balanceKeys = (d: Derived, book: 'customer' | 'supplier' | 'account') =>
  (book === 'customer' ? d.customerBalance : book === 'supplier' ? d.supplierBalance : d.accountBalance).keys();
import { applyRows, openStore, type Store } from '@/data/store';
import { dayOf, nextNumber } from '@/lib/showroom/format';
import type { Installment, Payment, Sale, ScooterUnit, ShowroomData } from '@/types/showroom';

type Row = { id: string; isDeleted?: boolean } & Record<string, unknown>;

let seed = 7;
const rand = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const money = () => Math.round(rand() * 5000000) / 100;
let uid = 0;
const id = (p: string) => `${p}x${uid++}`;
const TODAY = '2026-12-07';
const dayAt = (back: number) => new Date(Date.UTC(2026, 11, 7, 10) - back * 86400000 - int(0, 5) * 3600000);

function fail(what: string, a: unknown, b: unknown): never {
  console.error(`MISMATCH in ${what}\n  reference: ${JSON.stringify(a)?.slice(0, 400)}\n  quick:     ${JSON.stringify(b)?.slice(0, 400)}`);
  process.exit(1);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function sameMap(what: string, a: Map<string, unknown>, b: Map<string, unknown>, by: 'ref' | 'json' | 'number') {
  const keys = new Set([...a.keys(), ...b.keys()]);
  for (const k of keys) {
    const x = a.get(k);
    const y = b.get(k);
    if (by === 'number') {
      if (Math.abs(((x as number) || 0) - ((y as number) || 0)) > 0.001) fail(`${what}[${k}]`, x, y);
    } else if (by === 'ref') {
      if (x !== y) fail(`${what}[${k}]`, x, y);
    } else if (!same(x, y)) fail(`${what}[${k}]`, x, y);
  }
}

const ids = (list: Array<{ id: string }> | undefined) => (list || []).map((x) => x.id);

function compare(data: ShowroomData, d: Derived, today: string, label: string, withReports = false) {
  const r = reference(data, today);
  if (withReports) compareReports(data, d, r, today, label);
  const w = (s: string) => `${label}: ${s}`;
  for (const k of ['modelById', 'unitById', 'unitByNumber', 'partById', 'customerById', 'supplierById', 'accountById', 'branchById', 'saleById', 'purchaseById', 'paymentById'] as const) {
    sameMap(w(k), r[k] as Map<string, unknown>, d[k] as Map<string, unknown>, 'ref');
  }
  const lists = (m: Map<string, Array<{ id: string }>>) => new Map([...m].map(([k, v]) => [k, ids(v)]));
  sameMap(w('installmentsBySale'), lists(r.installmentsBySale), lists(d.installmentsBySale), 'json');
  sameMap(w('paymentsBySale'), lists(r.paymentsBySale), lists(d.paymentsBySale), 'json');
  if (!same([...r.reversedIds].sort(), [...d.reversedIds].sort())) fail(w('reversedIds'), [...r.reversedIds], [...d.reversedIds]);
  sameMap(w('saleFin'), r.saleFin, d.saleFin, 'json');
  // Figures made when asked: every one the reference has, and none it does not.
  for (const [k, v] of r.instFin) if (!same(v, d.instFin.get(k))) fail(w(`instFin[${k}]`), v, d.instFin.get(k));
  for (const i of data.installments) if (!r.instFin.has(i.id) && d.instFin.get(i.id)) fail(w(`instFin[${i.id}]`), undefined, d.instFin.get(i.id));
  for (const [k, v] of r.unitCost) if (!same(v, d.unitCost.get(k))) fail(w(`unitCost[${k}]`), v, d.unitCost.get(k));
  for (const u of data.units) if (!r.unitCost.has(u.id) && d.unitCost.get(u.id)) fail(w(`unitCost[${u.id}]`), undefined, d.unitCost.get(u.id));
  sameMap(w('partQty'), r.partQty, d.partQty, 'number');
  sameMap(w('customerBalance'), r.customerBalance, d.customerBalance, 'number');
  sameMap(w('supplierBalance'), r.supplierBalance, d.supplierBalance, 'number');
  sameMap(w('accountBalance'), r.accountBalance, d.accountBalance, 'number');
  sameMap(w('bookingAdvance'), r.bookingAdvance, d.bookingAdvance, 'number');

  // Ledgers: the same lines, in the same order, for every customer, supplier and account.
  const byOwner = new Map<string, unknown[]>();
  for (const e of r.ledger) {
    const key = `${e.book[0]}:${e.ownerId}`;
    if (!byOwner.has(key)) byOwner.set(key, []);
    byOwner.get(key)!.push(e);
  }
  const strip = (list: unknown[]) =>
    list.map((e) => Object.fromEntries(Object.entries(e as object).filter(([k, v]) => k !== 'o' && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))));
  // Every owner's ledger, made now if no screen asked for it yet (this also tests making a ledger
  // after changes, and later changes going into ledgers already made).
  const books = { c: 'customer', s: 'supplier', a: 'account' } as const;
  const owners = new Set([...byOwner.keys(), ...(['customer', 'supplier', 'account'] as const).flatMap((b) => [...balanceKeys(d, b)].map((o) => `${b[0]}:${o}`))]);
  const quick = new Map([...owners].map((key) => [key, strip(ledgerOf(d, books[key[0] as 'c'], key.slice(2)))]));
  for (const key of owners) if (!byOwner.has(key) && !(quick.get(key) || []).length) quick.delete(key);
  sameMap(w('ledger'), new Map([...byOwner].map(([k, v]) => [k, strip(v)])), quick, 'json');

  const open = [...r.instFin].filter(([, f]) => f.remaining > 0.5).map(([k]) => k).sort();
  if (!same(open, [...d.openInstallments.keys()].sort())) fail(w('openInstallments'), open.length, d.openInstallments.size);
  const openSales = [...r.saleFin].filter(([, f]) => f.balance > 0.5).map(([k]) => k).sort();
  if (!same(openSales, [...d.openSales.keys()].sort())) fail(w('openSales'), openSales.length, d.openSales.size);
  sameMap(w('installmentById'), new Map(data.installments.filter((i) => !i.isDeleted).map((i) => [i.id, i])), d.installmentById, 'ref');

  // Indexes: the same rows, in table order.
  const group = <T extends { id: string; isDeleted?: boolean }>(rows: T[], key: (x: T) => string[]) => {
    const m = new Map<string, string[]>();
    for (const x of rows) {
      if (x.isDeleted) continue;
      for (const k of new Set(key(x))) m.set(k, [...(m.get(k) || []), x.id]);
    }
    return m;
  };
  const asIds = (m: Map<string, Array<{ id: string }>>) => new Map([...m].map(([k, v]) => [k, ids(v)]));
  sameMap(w('salesByCustomer'), group(data.sales, (s) => [s.customerId]), asIds(d.salesByCustomer), 'json');
  sameMap(w('salesByUnit'), group(data.sales, (s) => s.lines.filter((l) => l.kind === 'unit' && l.unitId).map((l) => l.unitId!)), asIds(d.salesByUnit), 'json');
  sameMap(w('salesByRevenueDay'), group(data.sales, (s) => [dayOf(s.deliveredAt || s.date)]), asIds(d.salesByRevenueDay), 'json');
  sameMap(w('paymentsByDay'), group(data.payments, (p) => [dayOf(p.date)]), asIds(d.paymentsByDay), 'json');
  sameMap(w('paymentsByParty'), group(data.payments, (p) => [p.partyId]), asIds(d.paymentsByParty), 'json');

  const numbers: Array<[string, string, string[]]> = [
    ['sales', 'S-', data.sales.map((s) => s.number)],
    ['payments', 'R-', data.payments.map((p) => p.receiptNo)],
    ['payments', 'RV-', data.payments.map((p) => p.receiptNo)],
    ['payments', 'PV-', data.payments.map((p) => p.receiptNo)],
    ['expenses', 'EX-', data.expenses.map((e) => e.number)],
    ['purchase_invoices', 'PI-', data.purchase_invoices.map((p) => p.number)],
  ];
  for (const [table, prefix, existing] of numbers) {
    const a = nextNumber(prefix, existing);
    const b = nextDocNumber(d, table, prefix);
    if (a !== b) fail(w(`next ${prefix} number`), a, b);
  }
}

// ------------------------------------------------------------------
// Reports: every report, old code against new, for several ranges and branches
// ------------------------------------------------------------------

/** JSON without the ledger order field and without empty fields. */
const norm = (v: unknown) =>
  JSON.stringify(v, (k, x) => {
    if (k === 'o') return undefined;
    if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
    return Object.fromEntries(Object.keys(x).sort().map((key) => [key, (x as Record<string, unknown>)[key]]));
  });
/** For reports whose rows may come in another order when two rows tie (same day and amount). */
const normSet = (rows: unknown[]) => rows.map((x) => norm(x)).sort();

function compareReports(data: ShowroomData, d: Derived, rd: ReferenceDerived, today: string, label: string) {
  const B = before as unknown as Record<string, (...a: unknown[]) => unknown>;
  const A = after as unknown as Record<string, (...a: unknown[]) => unknown>;
  const check = (name: string, args: (dd: unknown) => unknown[], unordered?: (out: unknown) => unknown[]) => {
    const x = B[name](...args(rd));
    const y = A[name](...args(d));
    const ok = unordered ? same(normSet(unordered(x)), normSet(unordered(y))) : norm(x) === norm(y);
    if (!ok) fail(`${label}: report ${name}(${norm(args('d').slice(1)).slice(0, 160)})`, unordered ? normSet(unordered(x)).length : norm(x), unordered ? normSet(unordered(y)).length : norm(y));
  };
  const ranges = [undefined, { from: '2026-11-01', to: '2026-11-30' }, { from: '2026-06-01' }, { to: '2026-10-15' }, { from: today, to: today }];
  for (const branch of [before.ALL_BRANCHES, data.branches[0].id, 'b2']) {
    for (const range of ranges) {
      const f = { branch, range };
      check('salesList', (dd) => [data, dd, f]);
      for (const groupBy of ['day', 'model', 'salesperson']) check('salesRegister', (dd) => [data, dd, { ...f, groupBy }]);
      check('profitPerScooter', (dd) => [data, dd, f]);
      check('partsMargin', (dd) => [data, dd, f]);
      check('purchaseRegister', (dd) => [data, dd, f]);
      check('expenseReport', (dd) => [data, dd, f]);
      check('cashBook', (dd) => [data, dd, f]);
      check('cashBook', (dd) => [data, dd, { ...f, accountId: data.accounts[1].id }]);
      check('profitAndLoss', (dd) => [data, dd, f]);
      check('installmentCollection', (dd) => [data, dd, f]);
    }
    check('customerDues', (dd) => [data, dd, { branch, today }], (o) => o as unknown[]);
    check('recoveryList', (dd) => [data, dd, { branch, today, days: 30 }], (o) => o as unknown[]);
    check('warrantyExpiry', (dd) => [data, dd, { branch, today, withinDays: 500 }], (o) => o as unknown[]);
    check('dashboardStats', (dd) => [data, dd, { branch, today }]);
    check('stockReport', (dd) => [data, dd, { branch, today, includeBooked: true }]);
  }
  check('payables', (dd) => [data, dd, { today }]);
  check('partsStock', (dd) => [data, dd]);
  for (let k = 0; k < 6; k++) {
    const range = pick(ranges);
    const [c, s, a] = [pick(data.customers).id, pick(data.suppliers).id, pick(data.accounts).id];
    check('statement', (dd) => [dd, 'customer', c, range]);
    check('statement', (dd) => [dd, 'supplier', s, range]);
    check('statement', (dd) => [dd, 'account', a, range]);
    const unitId = pick(data.units).id;
    check('unitHistory', (dd) => [data, dd, unitId, today]);
  }
}

// ------------------------------------------------------------------
// Random changes
// ------------------------------------------------------------------

type Changes = Array<[string, Row[]]>;
const row = (r: object) => r as unknown as Row;
const touch = <T extends object>(r: T, patch: Partial<T>): Row => row({ ...r, ...patch, updatedAt: new Date().toISOString() });
const base = (p: string, at: string) => ({ id: id(p), createdAt: at, updatedAt: at });
const user = { userId: 'u1', userName: 'Check' };

function receiptFor(data: ShowroomData, d: Derived, sale: Sale, at: string, amount: number, inst?: Installment): Payment {
  return {
    ...base('r', at), receiptNo: nextDocNumber(d, 'payments', 'R-'), date: at, branchId: sale.branchId, ...user,
    direction: 'in', partyType: 'customer', partyId: sale.customerId, kind: inst ? 'installment' : 'sale_payment', saleId: sale.id, amount,
    splits: [
      { method: 'cash', accountId: data.accounts[0].id, amount: Math.round(amount * 60) / 100 },
      { method: 'bank', accountId: pick(data.accounts).id, amount: Math.round(amount * 40) / 100 },
    ],
    allocations: rand() < 0.1 ? [] : [{ saleId: sale.id, installmentId: inst?.id, amount: Math.round(amount * 90) / 100 }],
  };
}

function mutate(store: Store): Changes {
  const { data, derived: d } = store;
  const at = dayAt(int(0, 400)).toISOString();
  const day = at.slice(0, 10);
  const kind = int(0, 23);
  const liveSales = () => data.sales.filter((s) => !s.isDeleted);
  switch (kind) {
    case 0:
    case 1:
    case 2: {
      // Receipt against an installment (or the sale).
      const inst = pick(data.installments);
      const sale = d.saleById.get(inst.saleId) || pick(liveSales());
      return [['payments', [row(receiptFor(data, d, sale, at, money(), rand() < 0.8 ? inst : undefined))]]];
    }
    case 3: {
      // Reverse a receipt (sometimes one already reversed).
      const p = pick(data.payments);
      const rv: Payment = {
        ...p, ...base('rv', at), receiptNo: nextDocNumber(d, 'payments', 'RV-'), date: at, reversalOfId: p.id, reversalReason: 'check',
      };
      return [['payments', [row(rv)]]];
    }
    case 4: {
      // A sale is returned, cancelled, delivered or reopened.
      const s = pick(liveSales());
      const status = pick(['open', 'paid', 'returned', 'cancelled', 'booked'] as const);
      return [[
        'sales',
        [touch(s, {
          status,
          returnInfo: status === 'returned' ? { date: at, deduction: rand() < 0.5 ? 2500 : 0, ...user } : undefined,
          cancelInfo: status === 'cancelled' ? { date: at, forfeit: rand() < 0.5 ? 1000 : 0, ...user } : undefined,
          deliveredAt: status === 'open' && rand() < 0.5 ? at : s.deliveredAt,
        })],
      ]];
    }
    case 5:
    case 6: {
      // New sale (or booking) with a plan and a first receipt, sometimes to a new customer.
      const customer = rand() < 0.3 ? { ...base('c', at), name: 'New', phone: '0300', openingBalance: rand() < 0.3 ? money() : 0, branchId: data.branches[0].id, isActive: true } : pick(data.customers);
      const unit = pick(data.units);
      const total = 150000 + int(0, 500) * 100;
      const sale: Sale = {
        ...base('s', at), number: nextDocNumber(d, 'sales', 'S-'), date: at, branchId: data.branches[0].id, customerId: customer.id,
        salespersonId: 'u1', salespersonName: 'Check', paymentMode: 'installment', status: rand() < 0.2 ? 'booked' : 'open',
        lines: [
          { id: id('l'), kind: 'unit', unitId: rand() < 0.9 ? unit.id : undefined, modelId: unit.modelId, description: 'Scooter', qty: 1, price: total, discount: 0, cost: 1 },
          { id: id('l'), kind: rand() < 0.5 ? 'part' : 'free', partId: pick(data.parts).id, description: 'Part', qty: int(1, 3), price: 0, discount: 0, cost: 1 },
        ],
        subtotal: total, discount: 0, chargesTotal: 0, markupAmount: 0, total, tradeInValue: 0,
      };
      const insts: Installment[] = Array.from({ length: int(0, 6) }, (_, k) => ({
        ...base('i', at), saleId: sale.id, customerId: customer.id, seq: k + 1,
        dueDate: dayAt(int(-60, 60)).toISOString().slice(0, 10), amount: 10000, lateFee: rand() < 0.2 ? 500 : 0,
      }));
      const out: Changes = [];
      if (!d.customerById.has(customer.id)) out.push(['customers', [row(customer)]]);
      out.push(['sales', [row(sale)]], ['installments', insts.map(row)], ['payments', [row(receiptFor(data, d, sale, at, 20000, insts[0]))]]);
      out.push(['units', [touch(unit, { status: 'sold_due', saleId: sale.id })]]);
      return out;
    }
    case 7: {
      // Late fee charged, changed or removed; due date moved.
      const i = pick(data.installments);
      return [['installments', [touch(i, { lateFee: pick([0, 250, 500]), lateFeeAssessedAt: rand() < 0.5 ? at : undefined, dueDate: rand() < 0.3 ? day : i.dueDate, seq: rand() < 0.1 ? int(1, 12) : i.seq })]]];
    }
    case 8:
      return [['installments', [touch(pick(data.installments), { isDeleted: rand() < 0.7 })]]];
    case 9: {
      // Scooter renumbered, moved to another model, deleted or restored.
      const u = pick(data.units);
      const other = pick(data.units);
      const patch: Partial<ScooterUnit> = pick([
        { chassisNo: `NEW${uid++}` },
        { motorNo: rand() < 0.5 ? other.chassisNo : `M${uid++}` },
        { modelId: pick(data.models).id },
        { isDeleted: !u.isDeleted },
        { purchaseCost: money(), extraCost: 100 },
      ]);
      return [['units', [touch(u, patch)]]];
    }
    case 10: {
      const m = pick(data.models);
      return [['models', [touch(m, pick([{ name: `Renamed ${uid++}` }, { isDeleted: !m.isDeleted }, { salePrice: 1 }]))]]];
    }
    case 11: {
      const c = pick(data.customers);
      return [['customers', [touch(c, pick([{ openingBalance: pick([0, 1500.5, -700]) }, { isDeleted: !c.isDeleted }, { name: 'Edited' }]))]]];
    }
    case 12: {
      // Expense added, edited or deleted (sometimes linked to a scooter).
      if (rand() < 0.5 || !data.expenses.length) {
        const e = { ...base('e', at), number: nextDocNumber(d, 'expenses', 'EX-'), date: day, category: 'Repair', amount: money(), accountId: pick(data.accounts).id, method: 'cash', unitId: rand() < 0.5 ? pick(data.units).id : undefined, branchId: data.branches[0].id, ...user };
        return [['expenses', [row(e)]]];
      }
      const e = pick(data.expenses);
      return [['expenses', [touch(e, pick([{ amount: money() }, { isDeleted: !e.isDeleted }, { unitId: pick(data.units).id }, { date: day }]))]]];
    }
    case 13: {
      const inv = pick(data.purchase_invoices);
      return [[
        'purchase_invoices',
        [touch(inv, pick([
          { status: inv.status === 'posted' ? 'cancelled' : 'posted' },
          { total: money(), extraCostsPaidTo: 'separately', extraCostTotal: 800, extraCostsAccountId: data.accounts[0].id, extraCosts: [{ label: 'Freight', amount: 800 }] },
          { lines: [...inv.lines, { id: id('pl'), kind: 'part', partId: pick(data.parts).id, description: 'Part', qty: int(1, 20), unitCost: 10 }] },
          { isDeleted: !inv.isDeleted },
        ] as Array<Partial<typeof inv>>))],
      ]];
    }
    case 14: {
      const r = { ...base('pr', at), number: nextDocNumber(d, 'purchase_returns', 'PR-'), supplierId: pick(data.suppliers).id, date: day, branchId: data.branches[0].id, unitIds: [], partLines: [{ partId: pick(data.parts).id, qty: int(1, 5), unitCost: 10 }], amount: money(), ...user };
      const old = data.purchase_returns.length && rand() < 0.4 ? pick(data.purchase_returns) : undefined;
      return [['purchase_returns', [old ? touch(old, { isDeleted: !old.isDeleted }) : row(r)]]];
    }
    case 15: {
      const a = { ...base('adj', at), partId: pick(data.parts).id, qtyChange: int(-5, 5), reason: 'count', date: day, branchId: data.branches[0].id, ...user };
      return [['part_adjustments', [row(a)]], ['parts', [touch(pick(data.parts), { openingQty: int(0, 50) })]]];
    }
    case 16: {
      // Payment to a supplier, or a refund from one.
      const out = rand() < 0.7;
      const amount = money();
      const p: Payment = {
        ...base('pv', at), receiptNo: nextDocNumber(d, 'payments', 'PV-'), date: at, branchId: data.branches[0].id, ...user,
        direction: out ? 'out' : 'in', partyType: 'supplier', partyId: pick(data.suppliers).id, kind: out ? 'supplier_payment' : 'supplier_refund',
        amount, splits: [{ method: 'bank', accountId: pick(data.accounts).id, amount, reference: 'TX' }], allocations: [],
      };
      return [['payments', [row(p)]]];
    }
    case 17: {
      // A sale moved to another customer, or its total and lines changed.
      const s = pick(liveSales());
      return [['sales', [touch(s, pick([{ customerId: pick(data.customers).id }, { total: s.total + 1000 }, { lines: s.lines.slice(0, 1) }, { isDeleted: true }, { number: s.number, branchId: 'b2' }]))]]];
    }
    case 18: {
      const a = pick(data.accounts);
      return [['accounts', [touch(a, { openingBalance: pick([0, 50000, -1200.25]) })]], ['suppliers', [touch(pick(data.suppliers), { openingBalance: pick([0, 9000, -300]) })]]];
    }
    case 19: {
      // Refund paid to a customer, credit applied, trade-in.
      const s = pick(liveSales());
      const amount = money();
      const k = pick(['refund', 'credit_applied', 'trade_in'] as const);
      const p: Payment = {
        ...base('r', at), receiptNo: nextDocNumber(d, 'payments', k === 'refund' ? 'PV-' : 'R-'), date: at, branchId: s.branchId, ...user,
        direction: k === 'refund' ? 'out' : 'in', partyType: 'customer', partyId: s.customerId, kind: k, saleId: s.id, amount,
        splits: k === 'refund' ? [{ method: 'cash', accountId: data.accounts[0].id, amount }] : [],
        allocations: k === 'refund' ? [] : [{ saleId: s.id, amount }],
      };
      return [['payments', [row(p)]]];
    }
    case 20: {
      // A receipt arrives again from the cloud, changed (or marked deleted).
      const p = pick(data.payments);
      return [['payments', [touch(p, pick([{ isDeleted: !p.isDeleted }, { amount: p.amount }, { date: at }, { allocations: [] }, { note: 'edited' }]))]]];
    }
    case 21: {
      // A reversal goes away again, or the same rows arrive twice.
      const rv = data.payments.filter((p) => p.reversalOfId);
      if (rv.length) return [['payments', [touch(pick(rv), { isDeleted: rand() < 0.6 })]]];
      const p = pick(data.payments);
      return [['payments', [row(p), row(p)]]];
    }
    case 22: {
      // Two scooters given the same number, then one changed.
      const [a, b] = [pick(data.units), pick(data.units)];
      return [['units', [touch(a, { chassisNo: b.chassisNo })]]];
    }
    default: {
      // Several unrelated changes in one save.
      return [...mutate(store), ...mutate(store), ...mutate(store)];
    }
  }
}

const rounds = Number(process.argv[2] || 4000);
const data = generate({ years: 0.12, salesPerDay: 6, today: TODAY });
let store = openStore(data, TODAY);
compare(store.data, store.derived, TODAY, 'start', true);

let today = TODAY;
for (let n = 1; n <= rounds; n++) {
  store = applyRows(store, mutate(store), today);
  if (n % 400 === 0) {
    // Midnight passes: due dates are judged against the new day.
    const next = new Date(new Date(today).getTime() + 86400000 * int(1, 20)).toISOString().slice(0, 10);
    store = { ...store, derived: deriveForDay(store.derived, next) };
    today = next;
  }
  if (n < 200 || n % 5 === 0) compare(store.data, store.derived, today, `after change ${n}`, n % 100 === 0);
}
compare(store.data, derive(store.data, today), today, 'worked out from nothing', true);
console.log(`OK: ${rounds} random changes, every balance, ledger and total matched the reference.`);
