/**
 * Speed test at "many years of data" size. Run with: npm run bench -- <years> <sales a day>
 * Prints how long saving and each screen's work take, so a slow-down is seen before users see it.
 */
import { generate, sizes } from './gen';
import { derive as referenceDerive } from './referenceDerive';
import { derive, ledgerOf, nextDocNumber } from '@/lib/showroom/derive';
import * as reports from '@/lib/showroom/reports';
import { lateFeesDue, openSalesOf } from '@/lib/showroom/installments';
import { applyRows, openStore } from '@/data/store';
import type { Installment, Payment, Sale, ShowroomData } from '@/types/showroom';

const years = Number(process.argv[2] || 10);
const salesPerDay = Number(process.argv[3] || 15);
const today = '2026-12-07';

function time<T>(label: string, fn: () => T, runs = 3): T {
  let best = Infinity;
  let out!: T;
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    out = fn();
    best = Math.min(best, performance.now() - t);
  }
  console.log(`${label.padEnd(46)} ${best.toFixed(1).padStart(9)} ms`);
  return out;
}

console.log(`\n${years} years at ${salesPerDay} sales a day`);
const t = performance.now();
const full = generate({ years, salesPerDay, today });
const { audit_log: audit, ...rest } = full as ShowroomData & { audit_log: unknown[] };
const data = rest as ShowroomData;
console.log(`generated in ${((performance.now() - t) / 1000).toFixed(1)} s`, sizes(full));
console.log(`(activity log entries kept on disk only: ${audit.length})`);
console.log(`heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB\n`);

console.log('-- Opening the app (once a day)');
time('old: work out all balances', () => referenceDerive({ ...data, audit_log: [] } as never, today), 1);
let store = time('new: work out all balances', () => openStore(data, today), 2);
const d = store.derived;

console.log('\n-- Saving (every sale, receipt, expense)');
const c = data.customers[5];
const sale0 = data.sales.find((s) => s.customerId === c.id)!;
let n = 0;
const at = () => new Date(Date.UTC(2026, 11, 7, 9, 0, n++)).toISOString();
time('save a receipt', () => {
  const p: Payment = {
    ...data.payments[data.payments.length - 1], id: `bench-r${n}`, createdAt: at(), updatedAt: at(), date: at(),
    receiptNo: nextDocNumber(store.derived, 'payments', 'R-'), partyId: sale0.customerId, saleId: sale0.id,
    allocations: [{ saleId: sale0.id, amount: 1000 }], amount: 1000,
  };
  store = applyRows(store, [['payments', [p as never]]], today);
}, 5);
time('save a sale on 12 installments', () => {
  const s: Sale = { ...sale0, id: `bench-s${n}`, number: nextDocNumber(store.derived, 'sales', 'S-'), date: at(), createdAt: at(), updatedAt: at() };
  const insts: Installment[] = Array.from({ length: 12 }, (_, k) => ({
    ...data.installments[0], id: `bench-i${n}-${k}`, saleId: s.id, customerId: s.customerId, seq: k + 1, dueDate: `2027-${String((k % 12) + 1).padStart(2, '0')}-07`,
  }));
  const p: Payment = { ...data.payments[0], id: `bench-p${n}`, receiptNo: nextDocNumber(store.derived, 'payments', 'R-'), saleId: s.id, partyId: s.customerId, allocations: [{ saleId: s.id, amount: 50000 }], date: at() };
  const unit = { ...data.units[data.units.length - 1], status: 'sold_due', saleId: s.id, updatedAt: at() };
  store = applyRows(store, [['sales', [s as never]], ['installments', insts as never[]], ['payments', [p as never]], ['units', [unit as never]]], today);
}, 5);
time('save an expense', () => {
  const e = { ...data.expenses[0], id: `bench-e${n}`, number: nextDocNumber(store.derived, 'expenses', 'EX-'), date: today, createdAt: at(), updatedAt: at() };
  store = applyRows(store, [['expenses', [e as never]]], today);
}, 5);
time('next receipt number', () => nextDocNumber(store.derived, 'payments', 'R-'));

console.log('\n-- Screens');
const month = { from: '2026-11-01', to: '2026-11-30' };
const f = { branch: reports.ALL_BRANCHES, range: month };
const all = { branch: reports.ALL_BRANCHES };
time('dashboard', () => reports.dashboardStats(data, d, { today }));
time('late fees due', () => lateFeesDue(d, today));
time('open sales of one customer', () => openSalesOf(c.id, d));
time('customer ledger (one customer, first time)', () => ledgerOf(d, 'customer', c.id), 1);
time('cash account ledger (first time, all receipts)', () => ledgerOf(d, 'account', data.accounts[0].id), 1);
time('statement (one customer, one month)', () => reports.statement(d, 'customer', c.id, month));
time('cash book (all accounts, one month)', () => reports.cashBook(data, d, f));
time('statement (one supplier, all time)', () => reports.statement(d, 'supplier', data.suppliers[3].id));
time('cash book (all accounts, all time)', () => reports.cashBook(data, d, all), 1);
time('sales list (one month)', () => reports.salesList(data, d, f));
time('sales list (all time)', () => reports.salesList(data, d, all), 1);
time('sales by day (one month)', () => reports.salesRegister(data, d, { ...f, groupBy: 'day' }));
time('profit per scooter (one month)', () => reports.profitPerScooter(data, d, f));
time('customer dues', () => reports.customerDues(data, d, { today }));
time('recovery list', () => reports.recoveryList(data, d, { today }));
time('supplier payables', () => reports.payables(data, d, { today }));
time('stock report', () => reports.stockReport(data, d, {}));
time('profit and loss (one month)', () => reports.profitAndLoss(data, d, f));
time('profit and loss (all time)', () => reports.profitAndLoss(data, d, all), 1);
time('installment collection (one month)', () => reports.installmentCollection(data, d, f));
time('warranty expiry', () => reports.warrantyExpiry(data, d, { today, withinDays: 30 }));
time('scooter history (one scooter)', () => reports.unitHistory(data, d, data.units[100].id, today));
console.log(`\nheap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
void derive;
