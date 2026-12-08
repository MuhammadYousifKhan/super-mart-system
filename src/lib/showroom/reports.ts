/**
 * Report calculations: pure functions over the showroom data and derived balances. The pages in
 * src/pages/Reports.tsx and Dashboard.tsx only present what these return, so every figure can be
 * checked without a browser.
 *
 * Conventions:
 * - A date range is inclusive, YYYY-MM-DD; an empty end means open-ended.
 * - Revenue belongs to revenueDate(sale): the delivery day for a booking, otherwise the sale day.
 * - A scooter's cost is purchase cost + its share of the invoice's extra costs + expenses linked to
 *   it (spec: "a repair or transport cost for one unit is added to that unit's cost"). Linked
 *   expenses are therefore cost of goods, never operating expenses.
 */
import type {
  Expense,
  Installment,
  Part,
  Payment,
  PurchaseInvoice,
  RecurringExpense,
  Sale,
  SaleLine,
  ScooterModel,
  ScooterUnit,
  ShowroomData,
  UnitStatus,
} from '@/types/showroom';
import {
  accountLinesFrom,
  cmpEntry,
  dayBounds,
  daysOf,
  isDelivered,
  lateFeeLines,
  ledgerOf,
  revenueDate,
  unitStatusOf,
  type Derived,
  type LedgerBook,
  type LedgerEntry,
  type UnitCost,
} from './derive';
import { addPeriods } from './installments';
import { cmpName, cmpText, dayOf, dayRangeTest, monthKey, parseDay, round2, todayStr } from './format';

// ------------------------------------------------------------------
// Shared helpers
// ------------------------------------------------------------------

/** Same value as ALL_BRANCHES in components/showroom/common.tsx. */
export const ALL_BRANCHES = '__all__';

export interface DateRange {
  from?: string;
  to?: string;
}

export interface Filters {
  range?: DateRange;
  branch?: string;
}

export const branchOk = (rowBranch: string | undefined, filter: string | undefined) =>
  !filter || filter === ALL_BRANCHES || !rowBranch || rowBranch === filter;

export const inRange = (day: string, r: DateRange | undefined) =>
  !!day && (!r || ((!r.from || day >= r.from) && (!r.to || day <= r.to)));

/** Whole days from `a` to `b` (YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

const live = <T extends { isDeleted?: boolean }>(rows: T[]) => rows.filter((r) => !r.isDeleted);
const sum = (xs: number[]) => round2(xs.reduce((t, x) => t + (Number(x) || 0), 0));

export const modelName = (m: ScooterModel | undefined) => (m ? `${m.brand} ${m.name}` : '-');

/** Receipts and vouchers that count: not reversed and not reversals themselves. */
export function effectivePayments(data: ShowroomData, d: Derived): Payment[] {
  return data.payments.filter((p) => !p.isDeleted && !p.reversalOfId && !d.reversedIds.has(p.id));
}

/** Cash that actually moved in a payment (+ in, - out), counting a reversal as the opposite. */
export function paymentCashEffect(p: Payment): number {
  const amt = sum((p.splits || []).map((s) => s.amount));
  const sign = (p.direction === 'in' ? 1 : -1) * (p.reversalOfId ? -1 : 1);
  return round2(sign * amt);
}

// ------------------------------------------------------------------
// Sale economics (shared by sales, profit per scooter and P&L)
// ------------------------------------------------------------------

export interface UnitLineEconomics {
  line: SaleLine;
  gross: number; // price x qty
  lineDiscount: number;
  overallShare: number;
  net: number;
  cost: UnitCost;
}

export interface SaleEconomics {
  sale: Sale;
  day: string;
  overallDiscount: number;
  units: UnitLineEconomics[];
  partsNet: number;
  partsCost: number;
  freeCost: number;
  charges: number;
  markup: number;
  /** All goods cost: scooters + parts + free items. */
  cogs: number;
}

/**
 * Splits a sale into what it earned and what it cost. The overall discount (sale discount minus
 * line discounts) is shared over the goods lines by value; the last line takes the rounding.
 */
export function saleEconomics(sale: Sale, d: Derived): SaleEconomics {
  const goods = sale.lines.filter((l) => l.kind === 'unit' || l.kind === 'part');
  const goodsGross = goods.reduce((t, l) => t + l.price * l.qty, 0);
  const overall = round2(sale.discount - goods.reduce((t, l) => t + (l.discount || 0), 0));
  const shares = new Map<string, number>();
  let given = 0;
  goods.forEach((l, i) => {
    const share =
      i === goods.length - 1 ? round2(overall - given) : goodsGross > 0 ? round2((overall * l.price * l.qty) / goodsGross) : 0;
    given = round2(given + share);
    shares.set(l.id, share);
  });

  const units: UnitLineEconomics[] = [];
  let partsNet = 0;
  let partsCost = 0;
  let freeCost = 0;
  let charges = 0;
  for (const l of sale.lines) {
    const gross = round2(l.price * l.qty);
    if (l.kind === 'unit') {
      const lineDiscount = l.discount || 0;
      const overallShare = shares.get(l.id) || 0;
      const cost =
        (l.unitId && d.unitCost.get(l.unitId)) || { purchase: l.cost || 0, extra: 0, linked: 0, total: l.cost || 0 };
      units.push({ line: l, gross, lineDiscount, overallShare, net: round2(gross - lineDiscount - overallShare), cost });
    } else if (l.kind === 'part') {
      partsNet += gross - (l.discount || 0) - (shares.get(l.id) || 0);
      partsCost += l.cost || 0;
    } else if (l.kind === 'free') {
      freeCost += l.cost || 0;
    } else if (l.kind === 'charge') {
      charges += gross;
    }
  }
  partsNet = round2(partsNet);
  partsCost = round2(partsCost);
  freeCost = round2(freeCost);
  charges = round2(charges);
  const cogs = round2(units.reduce((t, u) => t + u.cost.total, 0) + partsCost + freeCost);
  return {
    sale,
    day: dayOf(revenueDate(sale)),
    overallDiscount: overall,
    units,
    partsNet,
    partsCost,
    freeCost,
    charges,
    markup: round2(sale.markupAmount || 0),
    cogs,
  };
}

/** Delivered sales (open, paid or later returned) whose revenue day is in the range. */
export function deliveredSales(d: Pick<Derived, 'salesByRevenueDay'>, f: Filters): Sale[] {
  // Only the days in the range are looked at, not every sale ever made.
  const out: Sale[] = [];
  for (const list of daysOf(d.salesByRevenueDay, f.range?.from, f.range?.to)) {
    for (const s of list) if (isDelivered(s) && branchOk(s.branchId, f.branch)) out.push(s);
  }
  return out.sort((a, b) => cmpText(revenueDate(a), revenueDate(b)));
}

// ------------------------------------------------------------------
// a. Stock report
// ------------------------------------------------------------------

export interface StockUnitRow {
  unitId: string;
  modelId: string;
  model: string;
  category: string;
  color: string;
  branch: string;
  chassisNo: string;
  motorNo: string;
  condition: string;
  status: UnitStatus;
  supplier: string;
  stockInDate: string;
  days: number;
  aged: boolean;
  cost: number;
  salePrice: number;
}

export interface StockModelRow {
  modelId: string;
  model: string;
  inStock: number;
  booked: number;
  colors: string;
  cost: number;
  saleValue: number;
  oldestDays: number;
  aged: number;
}

export function stockReport(
  data: ShowroomData,
  d: Derived,
  opts: { branch?: string; today?: string; agingDays?: number; includeBooked?: boolean }
): { rows: StockUnitRow[]; byModel: StockModelRow[]; totals: { inStock: number; booked: number; cost: number; saleValue: number; aged: number } } {
  const today = opts.today || todayStr();
  const aging = opts.agingDays || 90;
  const rows: StockUnitRow[] = [];
  for (const u of live(data.units)) {
    const status = unitStatusOf(u, d);
    if (status !== 'in_stock' && !(opts.includeBooked && status === 'booked')) continue;
    if (!branchOk(u.branchId, opts.branch)) continue;
    const m = d.modelById.get(u.modelId);
    const days = u.stockInDate ? Math.max(0, daysBetween(u.stockInDate, today)) : 0;
    rows.push({
      unitId: u.id,
      modelId: u.modelId,
      model: modelName(m),
      category: m?.category || '',
      color: u.color,
      branch: d.branchById.get(u.branchId)?.name || '',
      chassisNo: u.chassisNo,
      motorNo: u.motorNo,
      condition: u.condition === 'used' ? 'Used' : 'New',
      status,
      supplier: u.supplierId ? d.supplierById.get(u.supplierId)?.name || '' : u.tradeInId ? 'Trade-in' : '',
      stockInDate: u.stockInDate,
      days,
      aged: days >= aging,
      cost: d.unitCost.get(u.id)?.total ?? u.purchaseCost,
      salePrice: u.salePrice,
    });
  }
  rows.sort((a, b) => cmpName(a.model, b.model) || b.days - a.days);

  const byModelMap = new Map<string, StockModelRow & { colorSet: Map<string, number> }>();
  for (const r of rows) {
    let m = byModelMap.get(r.modelId);
    if (!m) {
      m = { modelId: r.modelId, model: r.model, inStock: 0, booked: 0, colors: '', cost: 0, saleValue: 0, oldestDays: 0, aged: 0, colorSet: new Map() };
      byModelMap.set(r.modelId, m);
    }
    if (r.status === 'booked') m.booked += 1;
    else m.inStock += 1;
    m.cost = round2(m.cost + r.cost);
    m.saleValue = round2(m.saleValue + r.salePrice);
    m.oldestDays = Math.max(m.oldestDays, r.days);
    if (r.aged) m.aged += 1;
    m.colorSet.set(r.color, (m.colorSet.get(r.color) || 0) + 1);
  }
  const byModel = [...byModelMap.values()]
    .map(({ colorSet, ...m }) => ({ ...m, colors: [...colorSet].map(([c, n]) => `${c} ${n}`).join(', ') }))
    .sort((a, b) => b.inStock - a.inStock || cmpName(a.model, b.model));

  return {
    rows,
    byModel,
    totals: {
      inStock: rows.filter((r) => r.status === 'in_stock').length,
      booked: rows.filter((r) => r.status === 'booked').length,
      cost: sum(rows.map((r) => r.cost)),
      saleValue: sum(rows.map((r) => r.salePrice)),
      aged: rows.filter((r) => r.aged).length,
    },
  };
}

export interface PartStockRow {
  partId: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  qty: number;
  minQty: number;
  low: boolean;
  unitCost: number;
  salePrice: number;
  costValue: number;
  saleValue: number;
}

export function partsStock(data: ShowroomData, d: Derived): PartStockRow[] {
  return live(data.parts)
    .filter((p) => p.isActive !== false)
    .map((p: Part) => {
      const qty = d.partQty.get(p.id) || 0;
      return {
        partId: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode || '',
        category: p.category,
        qty,
        minQty: p.minQty || 0,
        low: qty <= (p.minQty || 0),
        unitCost: p.unitCost,
        salePrice: p.salePrice,
        costValue: round2(Math.max(0, qty) * p.unitCost),
        saleValue: round2(Math.max(0, qty) * p.salePrice),
      };
    })
    .sort((a, b) => Number(b.low) - Number(a.low) || cmpName(a.name, b.name));
}

// ------------------------------------------------------------------
// b. Unit history
// ------------------------------------------------------------------

export interface WarrantyLine {
  part: string;
  months: number;
  extraMonths: number;
  km?: number;
  start?: string;
  end?: string;
  daysLeft?: number;
}

export interface UnitHistory {
  unit: ScooterUnit;
  model?: ScooterModel;
  status: UnitStatus;
  cost: UnitCost;
  supplierName?: string;
  invoice?: PurchaseInvoice;
  returnNumber?: string;
  tradeInFrom?: { saleNumber?: string; customer?: string; agreedValue: number; date: string };
  sales: Array<{ sale: Sale; customer: string; phone: string; balance: number; status: string }>;
  currentSale?: Sale;
  payments: Payment[];
  linkedExpenses: Expense[];
  warranty: WarrantyLine[];
}

export function warrantyLines(model: ScooterModel | undefined, start: string | undefined, today = todayStr()): WarrantyLine[] {
  return (model?.warranty || []).map((w) => {
    const months = (w.months || 0) + (w.extraMonths || 0);
    const end = start && months ? addPeriods(start, months, 'monthly') : undefined;
    return {
      part: w.part,
      months: w.months || 0,
      extraMonths: w.extraMonths || 0,
      km: w.km,
      start,
      end,
      daysLeft: end ? daysBetween(today, end) : undefined,
    };
  });
}

export function unitHistory(data: ShowroomData, d: Derived, unitId: string, today = todayStr()): UnitHistory | undefined {
  const unit = d.unitById.get(unitId) || data.units.find((u) => u.id === unitId);
  if (!unit) return undefined;
  const model = d.modelById.get(unit.modelId);
  const sales = (d.salesByUnit.get(unitId) || [])
    .slice()
    .sort((a, b) => cmpText(a.date, b.date))
    .map((sale) => {
      const c = d.customerById.get(sale.customerId);
      const fin = d.saleFin.get(sale.id);
      return { sale, customer: c?.name || '-', phone: c?.phone || '', balance: fin?.balance || 0, status: fin?.status || sale.status };
    });
  const currentSale = unit.saleId ? d.saleById.get(unit.saleId) : undefined;
  const ret = live(data.purchase_returns).find((r) => r.unitIds.includes(unitId));
  const tradeIn = unit.tradeInId ? data.trade_ins.find((t) => t.id === unit.tradeInId) : undefined;
  const tiSale = tradeIn ? d.saleById.get(tradeIn.saleId) : undefined;
  const delivered = currentSale && isDelivered(currentSale) && currentSale.status !== 'returned';
  return {
    unit,
    model,
    status: unitStatusOf(unit, d),
    cost: d.unitCost.get(unitId) || { purchase: unit.purchaseCost, extra: unit.extraCost, linked: 0, total: unit.purchaseCost + unit.extraCost },
    supplierName: unit.supplierId ? d.supplierById.get(unit.supplierId)?.name : undefined,
    invoice: unit.purchaseInvoiceId ? d.purchaseById.get(unit.purchaseInvoiceId) || data.purchase_invoices.find((p) => p.id === unit.purchaseInvoiceId) : undefined,
    returnNumber: ret?.number,
    tradeInFrom: tradeIn
      ? { saleNumber: tiSale?.number, customer: d.customerById.get(tradeIn.customerId)?.name, agreedValue: tradeIn.agreedValue, date: tradeIn.date }
      : undefined,
    sales,
    currentSale,
    payments: currentSale ? d.paymentsBySale.get(currentSale.id) || [] : [],
    linkedExpenses: live(data.expenses).filter((e) => e.unitId === unitId),
    warranty: warrantyLines(model, delivered ? dayOf(currentSale.deliveredAt || currentSale.date) : undefined, today),
  };
}

// ------------------------------------------------------------------
// c. Sales register
// ------------------------------------------------------------------

export interface SaleListRow {
  saleId: string;
  number: string;
  day: string;
  customer: string;
  salesperson: string;
  mode: string;
  status: string;
  model: string;
  chassisNo: string;
  items: string;
  total: number;
  discount: number;
  paid: number;
  balance: number;
  returned: boolean;
}

export function salesList(data: ShowroomData, d: Derived, f: Filters): SaleListRow[] {
  return deliveredSales(d, f).map((s) => {
    const fin = d.saleFin.get(s.id);
    const ul = s.lines.find((l) => l.kind === 'unit');
    const u = ul?.unitId ? d.unitById.get(ul.unitId) : undefined;
    return {
      saleId: s.id,
      number: s.number,
      day: dayOf(revenueDate(s)),
      customer: d.customerById.get(s.customerId)?.name || '-',
      salesperson: s.salespersonName,
      mode: s.paymentMode,
      status: fin?.status || s.status,
      model: ul ? modelName(d.modelById.get(ul.modelId || u?.modelId || '')) : '',
      chassisNo: u?.chassisNo || '',
      items: s.lines.map((l) => l.description).join(', '),
      total: s.total,
      discount: s.discount,
      paid: fin?.paid || 0,
      balance: fin?.balance || 0,
      returned: s.status === 'returned',
    };
  });
}

export type SalesGroupBy = 'day' | 'model' | 'salesperson';

export interface SalesGroupRow {
  key: string;
  label: string;
  count: number;
  scooters: number;
  value: number;
  discount: number;
  paid: number;
  balance: number;
  returned: number;
}

/** Sales by day, model or salesperson. Returned sales are counted apart and left out of the value. */
export function salesRegister(data: ShowroomData, d: Derived, f: Filters & { groupBy: SalesGroupBy }): SalesGroupRow[] {
  const map = new Map<string, SalesGroupRow>();
  for (const s of deliveredSales(d, f)) {
    const fin = d.saleFin.get(s.id);
    const unitLines = s.lines.filter((l) => l.kind === 'unit');
    const keys: Array<[string, string]> =
      f.groupBy === 'day'
        ? [[dayOf(revenueDate(s)), dayOf(revenueDate(s))]]
        : f.groupBy === 'salesperson'
          ? [[s.salespersonId || s.salespersonName, s.salespersonName || '-']]
          : unitLines.length
            ? unitLines.map((l) => {
                const mid = l.modelId || d.unitById.get(l.unitId || '')?.modelId || '';
                return [mid, modelName(d.modelById.get(mid))] as [string, string];
              })
            : [['__parts__', 'Parts & accessories only']];
    const [key, label] = keys[0];
    let row = map.get(key);
    if (!row) {
      row = { key, label, count: 0, scooters: 0, value: 0, discount: 0, paid: 0, balance: 0, returned: 0 };
      map.set(key, row);
    }
    if (s.status === 'returned') {
      row.returned += 1;
      continue;
    }
    row.count += 1;
    row.scooters += unitLines.length;
    row.value = round2(row.value + s.total);
    row.discount = round2(row.discount + s.discount);
    row.paid = round2(row.paid + (fin?.paid || 0));
    row.balance = round2(row.balance + (fin?.balance || 0));
  }
  const rows = [...map.values()];
  if (f.groupBy === 'day') rows.sort((a, b) => cmpText(a.key, b.key));
  else rows.sort((a, b) => b.value - a.value);
  return rows;
}

// ------------------------------------------------------------------
// d. Profit per scooter
// ------------------------------------------------------------------

export interface ScooterProfitRow {
  saleId: string;
  number: string;
  day: string;
  customer: string;
  salesperson: string;
  model: string;
  chassisNo: string;
  condition: string;
  price: number;
  discount: number;
  net: number;
  markup: number;
  purchase: number;
  extra: number;
  linked: number;
  freeItems: number;
  profit: number;
  margin: number;
}

/**
 * One row per scooter sold in the range (returned sales left out). Installment markup and the cost
 * of free items given with the scooter belong to the scooter's profit.
 */
export function profitPerScooter(data: ShowroomData, d: Derived, f: Filters): ScooterProfitRow[] {
  const rows: ScooterProfitRow[] = [];
  for (const s of deliveredSales(d, f)) {
    if (s.status === 'returned') continue;
    const e = saleEconomics(s, d);
    e.units.forEach((u, i) => {
      const unit = u.line.unitId ? d.unitById.get(u.line.unitId) : undefined;
      const markup = i === 0 ? e.markup : 0;
      const freeItems = i === 0 ? e.freeCost : 0;
      const profit = round2(u.net + markup - u.cost.purchase - u.cost.extra - u.cost.linked - freeItems);
      const revenue = u.net + markup;
      rows.push({
        saleId: s.id,
        number: s.number,
        day: e.day,
        customer: d.customerById.get(s.customerId)?.name || '-',
        salesperson: s.salespersonName,
        model: modelName(d.modelById.get(u.line.modelId || unit?.modelId || '')),
        chassisNo: unit?.chassisNo || '',
        condition: unit?.condition === 'used' ? 'Used' : 'New',
        price: u.gross,
        discount: round2(u.lineDiscount + u.overallShare),
        net: u.net,
        markup,
        purchase: u.cost.purchase,
        extra: u.cost.extra,
        linked: u.cost.linked,
        freeItems,
        profit,
        margin: revenue > 0 ? round2((profit / revenue) * 100) : 0,
      });
    });
  }
  return rows;
}

/** Margin on parts sold, and free items given with sales that had no scooter. */
export function partsMargin(data: ShowroomData, d: Derived, f: Filters): { net: number; cost: number; margin: number; charges: number } {
  let net = 0;
  let cost = 0;
  let charges = 0;
  for (const s of deliveredSales(d, f)) {
    if (s.status === 'returned') continue;
    const e = saleEconomics(s, d);
    net += e.partsNet;
    cost += e.partsCost + (e.units.length ? 0 : e.freeCost);
    charges += e.charges;
  }
  return { net: round2(net), cost: round2(cost), margin: round2(net - cost), charges: round2(charges) };
}

// ------------------------------------------------------------------
// e. Customer dues (receivables) and recovery list
// ------------------------------------------------------------------

export interface CustomerDueRow {
  customerId: string;
  name: string;
  phone: string;
  cnic: string;
  balance: number;
  oldestDay: string;
  ageDays: number;
  openSales: number;
  overdueCount: number;
  overdueAmount: number;
  nextDueDate: string;
  promisedDate: string;
}

export function customerDues(data: ShowroomData, d: Derived, opts: { branch?: string; today?: string }): CustomerDueRow[] {
  const today = opts.today || todayStr();
  const rows: CustomerDueRow[] = [];
  // Only customers who owe something are looked at, and only their own sales.
  for (const [customerId, balance] of d.customerBalance) {
    if (balance <= 0.5) continue;
    const c = d.customerById.get(customerId);
    if (!c || !branchOk(c.branchId, opts.branch)) continue;
    const sales = (d.salesByCustomer.get(c.id) || []).filter(
      (s) => isDelivered(s) && s.status !== 'returned' && (d.saleFin.get(s.id)?.balance || 0) > 0.5
    );
    const days = sales.map((s) => dayOf(revenueDate(s)));
    if ((c.openingBalance || 0) > 0) days.push(dayOf(c.createdAt));
    if (!days.length) {
      const first = ledgerOf(d, 'customer', c.id).find((e) => e.debit > 0);
      if (first) days.push(first.day);
    }
    const oldestDay = days.sort()[0] || today;
    let overdueCount = 0;
    let overdueAmount = 0;
    let nextDueDate = '';
    for (const s of sales) {
      for (const i of d.installmentsBySale.get(s.id) || []) {
        const fin = d.instFin.get(i.id);
        if (!fin || fin.remaining <= 0.5) continue;
        if (fin.state === 'overdue') {
          overdueCount += 1;
          overdueAmount += fin.remaining;
        } else if (!nextDueDate || i.dueDate < nextDueDate) nextDueDate = i.dueDate;
      }
    }
    const promised = sales.map((s) => s.promisedDate).filter(Boolean).sort()[0] || '';
    rows.push({
      customerId: c.id,
      name: c.name,
      phone: c.phone || '',
      cnic: c.cnic || '',
      balance,
      oldestDay,
      ageDays: Math.max(0, daysBetween(oldestDay, today)),
      openSales: sales.length,
      overdueCount,
      overdueAmount: round2(overdueAmount),
      nextDueDate,
      promisedDate: promised,
    });
  }
  return rows.sort((a, b) => cmpText(a.oldestDay, b.oldestDay) || b.balance - a.balance || cmpText(a.customerId, b.customerId));
}

export interface RecoveryRow {
  key: string;
  customerId: string;
  customer: string;
  phone: string;
  saleId: string;
  saleNumber: string;
  what: 'installment' | 'promise';
  seq?: number;
  dueDate: string;
  amount: number;
  daysLate: number;
  guarantor: string;
  guarantorPhone: string;
}

/** What to collect up to `days` ahead (overdue included): installments and promised partial payments. */
export function recoveryList(data: ShowroomData, d: Derived, opts: { branch?: string; today?: string; days?: number }): RecoveryRow[] {
  const today = opts.today || todayStr();
  const until = addDays(today, opts.days ?? 7);
  const rows: RecoveryRow[] = [];
  // Only sales with a balance still due are looked at.
  for (const s of d.openSales.values()) {
    if (!isDelivered(s) || s.status === 'returned' || !branchOk(s.branchId, opts.branch)) continue;
    const fin = d.saleFin.get(s.id);
    if (!fin || fin.balance <= 0.5) continue;
    const c = d.customerById.get(s.customerId);
    const base = {
      customerId: s.customerId,
      customer: c?.name || '-',
      phone: c?.phone || '',
      saleId: s.id,
      saleNumber: s.number,
      guarantor: s.plan?.guarantor?.name || '',
      guarantorPhone: s.plan?.guarantor?.phone || '',
    };
    const insts = d.installmentsBySale.get(s.id) || [];
    if (insts.length) {
      for (const i of insts) {
        const f = d.instFin.get(i.id);
        if (!f || f.remaining <= 0.5 || i.dueDate > until) continue;
        rows.push({ ...base, key: i.id, what: 'installment', seq: i.seq, dueDate: i.dueDate, amount: f.remaining, daysLate: Math.max(0, daysBetween(i.dueDate, today)) });
      }
    } else if (s.promisedDate && s.promisedDate <= until) {
      rows.push({ ...base, key: s.id, what: 'promise', dueDate: s.promisedDate, amount: fin.balance, daysLate: Math.max(0, daysBetween(s.promisedDate, today)) });
    }
  }
  return rows.sort((a, b) => cmpText(a.dueDate, b.dueDate) || b.amount - a.amount || cmpText(a.key, b.key));
}

// ------------------------------------------------------------------
// f. Supplier dues (payables), oldest first
// ------------------------------------------------------------------

export interface PayableItem {
  supplierId: string;
  supplier: string;
  ref: string;
  day: string;
  description: string;
  amount: number;
  settled: number;
  remaining: number;
  ageDays: number;
}

export interface SupplierDueRow {
  supplierId: string;
  name: string;
  phone: string;
  balance: number;
  oldestRef: string;
  oldestDay: string;
  ageDays: number;
  unpaidItems: number;
  billed: number;
  settled: number;
}

/**
 * What we owe each supplier. Payments and returns settle the oldest invoices first (FIFO), so
 * every invoice shows what is still open on it.
 */
export function payables(data: ShowroomData, d: Derived, opts: { today?: string }): { rows: SupplierDueRow[]; items: PayableItem[] } {
  const today = opts.today || todayStr();
  const rows: SupplierDueRow[] = [];
  const items: PayableItem[] = [];
  for (const s of live(data.suppliers)) {
    const entries = ledgerOf(d, 'supplier', s.id);
    if (!entries.length) continue;
    let pool = sum(entries.map((e) => e.debit));
    const billed = sum(entries.map((e) => e.credit));
    const open: PayableItem[] = [];
    for (const e of entries.filter((x) => x.credit > 0)) {
      const settled = round2(Math.min(pool, e.credit));
      pool = round2(pool - settled);
      const remaining = round2(e.credit - settled);
      if (remaining > 0.5) {
        open.push({
          supplierId: s.id,
          supplier: s.name,
          ref: e.ref,
          day: e.day,
          description: e.description,
          amount: e.credit,
          settled,
          remaining,
          ageDays: Math.max(0, daysBetween(e.day, today)),
        });
      }
    }
    const balance = d.supplierBalance.get(s.id) || 0;
    if (Math.abs(balance) <= 0.5) continue;
    items.push(...open);
    rows.push({
      supplierId: s.id,
      name: s.name,
      phone: s.phone || '',
      balance,
      oldestRef: open[0]?.ref || '',
      oldestDay: open[0]?.day || '',
      ageDays: open[0]?.ageDays || 0,
      unpaidItems: open.length,
      billed,
      settled: round2(billed - Math.max(0, balance)),
    });
  }
  rows.sort((a, b) => cmpText(a.oldestDay || '9999', b.oldestDay || '9999') || b.balance - a.balance);
  items.sort((a, b) => cmpText(a.day, b.day));
  return { rows, items };
}

// ------------------------------------------------------------------
// g. Ledger statement
// ------------------------------------------------------------------

export interface StatementRow extends LedgerEntry {
  balance: number;
}

/** Customer / supplier / account statement for a range, with the balance brought forward. */
export function statement(
  d: Derived,
  book: LedgerBook,
  ownerId: string,
  range?: DateRange
): { opening: number; rows: StatementRow[]; closing: number; debit: number; credit: number } {
  const sign = (e: LedgerEntry) => (book === 'supplier' ? e.credit - e.debit : e.debit - e.credit);
  // An account (cash, bank) with a start date: only the range is read, not years of receipts.
  const ranged = book === 'account' && range?.from ? accountLinesFrom(d, [ownerId], range.from, range.to) : undefined;
  const entries = ranged ? ranged.lines : ledgerOf(d, book, ownerId);
  const [lo, hi] = ranged ? [0, entries.length] : dayBounds(entries, range?.from, range?.to);
  let opening = ranged ? ranged.opening : 0;
  for (let i = 0; i < lo; i++) opening = round2(opening + sign(entries[i]));
  const rows: StatementRow[] = [];
  let bal = opening;
  for (let i = lo; i < hi; i++) {
    const e = entries[i];
    bal = round2(bal + sign(e));
    rows.push({ ...e, balance: bal });
  }
  return {
    opening,
    rows,
    closing: rows.length ? bal : opening,
    debit: sum(rows.map((r) => r.debit)),
    credit: sum(rows.map((r) => r.credit)),
  };
}

// ------------------------------------------------------------------
// h. Purchase register
// ------------------------------------------------------------------

export interface PurchaseRegisterRow {
  key: string;
  invoiceId: string;
  number: string;
  day: string;
  supplier: string;
  supplierInvoiceNo: string;
  item: string;
  kind: 'Scooter' | 'Part';
  qty: number;
  unitCost: number;
  amount: number;
  extra: number;
  chassisNos: string;
  status: string;
}

export function purchaseRegister(
  data: ShowroomData,
  d: Derived,
  f: Filters & { supplierId?: string; modelId?: string }
): { rows: PurchaseRegisterRow[]; invoices: number; total: number; extra: number; scooters: number } {
  const rows: PurchaseRegisterRow[] = [];
  // Deleted scooters are still listed on the invoices that brought them in.
  const unitById = { get: (id: string) => d.unitById.get(id) || data.units.find((u) => u.id === id) };
  const invs = live(data.purchase_invoices)
    .filter((p) => inRange(p.date, f.range) && branchOk(p.branchId, f.branch) && (!f.supplierId || p.supplierId === f.supplierId))
    .sort((a, b) => cmpText(a.date, b.date) || cmpText(a.number, b.number));
  let invoices = 0;
  for (const inv of invs) {
    let any = false;
    for (const l of inv.lines) {
      if (f.modelId && l.modelId !== f.modelId) continue;
      any = true;
      const units = (l.unitIds || []).map((id) => unitById.get(id)).filter(Boolean) as ScooterUnit[];
      rows.push({
        key: `${inv.id}:${l.id}`,
        invoiceId: inv.id,
        number: inv.number,
        day: inv.date,
        supplier: d.supplierById.get(inv.supplierId)?.name || '-',
        supplierInvoiceNo: inv.supplierInvoiceNo || '',
        item: l.description,
        kind: l.kind === 'model' ? 'Scooter' : 'Part',
        qty: l.qty,
        unitCost: l.unitCost,
        amount: round2(l.qty * l.unitCost),
        extra: sum(units.map((u) => u.extraCost || 0)),
        chassisNos: units.map((u) => u.chassisNo).join(', '),
        status: inv.status === 'cancelled' ? 'Cancelled' : 'Posted',
      });
    }
    if (any && inv.status === 'posted') invoices += 1;
  }
  const posted = rows.filter((r) => r.status === 'Posted');
  return {
    rows,
    invoices,
    total: sum(posted.map((r) => r.amount)),
    extra: sum(posted.map((r) => r.extra)),
    scooters: posted.filter((r) => r.kind === 'Scooter').reduce((t, r) => t + r.qty, 0),
  };
}

// ------------------------------------------------------------------
// i. Expense report
// ------------------------------------------------------------------

export interface ExpenseRow {
  id: string;
  number: string;
  day: string;
  category: string;
  amount: number;
  account: string;
  method: string;
  scooter: string;
  note: string;
  user: string;
  branch: string;
}

export interface ExpensePivotRow {
  category: string;
  byMonth: Record<string, number>;
  total: number;
  linked: number;
}

export function expenseReport(
  data: ShowroomData,
  d: Derived,
  f: Filters
): { rows: ExpenseRow[]; months: string[]; pivot: ExpensePivotRow[]; total: number; linkedTotal: number } {
  const list = live(data.expenses)
    .filter((e) => inRange(e.date, f.range) && branchOk(e.branchId, f.branch))
    .sort((a, b) => cmpText(a.date, b.date));
  const rows: ExpenseRow[] = list.map((e) => ({
    id: e.id,
    number: e.number,
    day: e.date,
    category: e.category,
    amount: e.amount,
    account: d.accountById.get(e.accountId)?.name || '',
    method: e.method,
    scooter: e.unitId ? d.unitById.get(e.unitId)?.chassisNo || 'scooter' : '',
    note: e.note || '',
    user: e.userName,
    branch: d.branchById.get(e.branchId)?.name || '',
  }));
  const months = [...new Set(list.map((e) => monthKey(e.date)))].sort();
  const pivotMap = new Map<string, ExpensePivotRow>();
  for (const e of list) {
    let p = pivotMap.get(e.category);
    if (!p) {
      p = { category: e.category, byMonth: {}, total: 0, linked: 0 };
      pivotMap.set(e.category, p);
    }
    const m = monthKey(e.date);
    p.byMonth[m] = round2((p.byMonth[m] || 0) + e.amount);
    p.total = round2(p.total + e.amount);
    if (e.unitId) p.linked = round2(p.linked + e.amount);
  }
  return {
    rows,
    months,
    pivot: [...pivotMap.values()].sort((a, b) => b.total - a.total),
    total: sum(list.map((e) => e.amount)),
    linkedTotal: sum(list.filter((e) => e.unitId).map((e) => e.amount)),
  };
}

// ------------------------------------------------------------------
// j. Cash book / day book
// ------------------------------------------------------------------

export interface CashBookRow {
  id: string;
  day: string;
  date: string;
  ref: string;
  account: string;
  description: string;
  inAmt: number;
  outAmt: number;
  balance: number;
}

export interface CashDayRow {
  day: string;
  opening: number;
  inAmt: number;
  outAmt: number;
  closing: number;
  entries: number;
}

/** Every rupee in and out of the chosen account(s), day by day, with opening and closing balances. */
export function cashBook(
  data: ShowroomData,
  d: Derived,
  f: Filters & { accountId?: string }
): { opening: number; rows: CashBookRow[]; days: CashDayRow[]; closing: number; totalIn: number; totalOut: number } {
  const all = !f.accountId || f.accountId === 'all';
  const counts = (e: LedgerEntry) => e.source === 'opening' || branchOk(e.branchId, f.branch);
  // Each account's own ledger is already in order: only the lines inside the range are gathered and sorted.
  const ownerIds = all ? [...d.accountBalance.keys()] : [f.accountId!];
  let opening = 0;
  let entries: LedgerEntry[] = [];
  if (f.range?.from) {
    // A range with a start date (a day, a month): only those days are read.
    const r = accountLinesFrom(d, ownerIds, f.range.from, f.range.to, counts);
    opening = r.opening;
    entries = r.lines;
  } else {
    for (const id of ownerIds) {
      const list = ledgerOf(d, 'account', id);
      const [, hi] = dayBounds(list, undefined, f.range?.to);
      for (let i = 0; i < hi; i++) if (counts(list[i])) entries.push(list[i]);
    }
    if (ownerIds.length > 1) entries.sort(cmpEntry);
  }
  let bal = opening;
  const rows: CashBookRow[] = [];
  for (const e of entries) {
    bal = round2(bal + e.debit - e.credit);
    rows.push({
      id: e.id,
      day: e.day,
      date: e.date,
      ref: e.ref,
      account: d.accountById.get(e.ownerId)?.name || '',
      description: e.description,
      inAmt: e.debit,
      outAmt: e.credit,
      balance: bal,
    });
  }
  const days: CashDayRow[] = [];
  let running = opening;
  for (const r of rows) {
    let day = days[days.length - 1];
    if (!day || day.day !== r.day) {
      day = { day: r.day, opening: running, inAmt: 0, outAmt: 0, closing: running, entries: 0 };
      days.push(day);
    }
    day.inAmt = round2(day.inAmt + r.inAmt);
    day.outAmt = round2(day.outAmt + r.outAmt);
    day.closing = r.balance;
    day.entries += 1;
    running = r.balance;
  }
  return {
    opening,
    rows,
    days,
    closing: rows.length ? bal : opening,
    totalIn: sum(rows.map((r) => r.inAmt)),
    totalOut: sum(rows.map((r) => r.outAmt)),
  };
}

// ------------------------------------------------------------------
// k. Profit and loss
// ------------------------------------------------------------------

export interface PnlRow {
  month: string;
  scooterSales: number;
  partsSales: number;
  charges: number;
  markup: number;
  /** Revenue of sales returned in this month (negative). */
  returns: number;
  revenue: number;
  cogsScooters: number;
  cogsParts: number;
  cogsFree: number;
  /** Cost of returned goods coming back (negative). */
  cogsReturned: number;
  cogs: number;
  gross: number;
  lateFees: number;
  deductions: number;
  forfeits: number;
  otherIncome: number;
  expenses: Record<string, number>;
  opex: number;
  net: number;
}

const emptyPnl = (month: string): PnlRow => ({
  month,
  scooterSales: 0,
  partsSales: 0,
  charges: 0,
  markup: 0,
  returns: 0,
  revenue: 0,
  cogsScooters: 0,
  cogsParts: 0,
  cogsFree: 0,
  cogsReturned: 0,
  cogs: 0,
  gross: 0,
  lateFees: 0,
  deductions: 0,
  forfeits: 0,
  otherIncome: 0,
  expenses: {},
  opex: 0,
  net: 0,
});

/**
 * Sales minus cost of scooters sold minus expenses, per month. Expenses linked to a scooter are in
 * the scooter's cost (cost of goods), not in operating expenses.
 */
export function profitAndLoss(data: ShowroomData, d: Derived, f: Filters): { months: PnlRow[]; total: PnlRow; categories: string[] } {
  const map = new Map<string, PnlRow>();
  const row = (day: string) => {
    const m = monthKey(day);
    if (!map.has(m)) map.set(m, emptyPnl(m));
    return map.get(m)!;
  };
  const inDays = dayRangeTest(f.range?.from, f.range?.to);
  // Sales whose revenue falls in the range: from the by-day index, not every sale ever made.
  for (const s of deliveredSales(d, f)) {
    const e = saleEconomics(s, d);
    const r = row(e.day);
    r.scooterSales += e.units.reduce((t, u) => t + u.net, 0);
    r.partsSales += e.partsNet;
    r.charges += e.charges;
    r.markup += e.markup;
    r.cogsScooters += e.units.reduce((t, u) => t + u.cost.total, 0);
    r.cogsParts += e.partsCost;
    r.cogsFree += e.freeCost;
  }
  // Returns and cancelled bookings: the status is checked first, so the date work is for these few only.
  for (const s of data.sales) {
    if (s.isDeleted || (s.status !== 'returned' && s.status !== 'cancelled') || !branchOk(s.branchId, f.branch)) continue;
    if (s.status === 'returned' && s.returnInfo && inDays(s.returnInfo.date)) {
      const r = row(dayOf(s.returnInfo.date));
      r.returns -= s.total;
      r.cogsReturned -= saleEconomics(s, d).cogs;
      r.deductions += s.returnInfo.deduction || 0;
    }
    if (s.status === 'cancelled' && s.cancelInfo?.forfeit && inDays(s.cancelInfo.date)) {
      row(dayOf(s.cancelInfo.date)).forfeits += s.cancelInfo.forfeit;
    }
  }
  // Late fees: only installments that were charged one are looked at.
  for (const fee of lateFeeLines(d)) {
    if (!branchOk(fee.branchId, f.branch) || !inRange(fee.day, f.range)) continue;
    row(fee.day).lateFees += fee.debit;
  }
  const categories = new Set<string>();
  for (const e of live(data.expenses)) {
    if (e.unitId || !inRange(e.date, f.range) || !branchOk(e.branchId, f.branch)) continue;
    const r = row(e.date);
    r.expenses[e.category] = round2((r.expenses[e.category] || 0) + e.amount);
    categories.add(e.category);
  }

  const finish = (r: PnlRow) => {
    for (const k of ['scooterSales', 'partsSales', 'charges', 'markup', 'returns', 'cogsScooters', 'cogsParts', 'cogsFree', 'cogsReturned', 'lateFees', 'deductions', 'forfeits'] as const) {
      r[k] = round2(r[k]);
    }
    r.revenue = round2(r.scooterSales + r.partsSales + r.charges + r.markup + r.returns);
    r.cogs = round2(r.cogsScooters + r.cogsParts + r.cogsFree + r.cogsReturned);
    r.gross = round2(r.revenue - r.cogs);
    r.otherIncome = round2(r.lateFees + r.deductions + r.forfeits);
    r.opex = sum(Object.values(r.expenses));
    r.net = round2(r.gross + r.otherIncome - r.opex);
    return r;
  };
  const months = [...map.values()].map(finish).sort((a, b) => cmpText(a.month, b.month));
  const total = emptyPnl('Total');
  for (const m of months) {
    for (const k of ['scooterSales', 'partsSales', 'charges', 'markup', 'returns', 'cogsScooters', 'cogsParts', 'cogsFree', 'cogsReturned', 'lateFees', 'deductions', 'forfeits'] as const) {
      total[k] += m[k];
    }
    for (const [c, v] of Object.entries(m.expenses)) total.expenses[c] = round2((total.expenses[c] || 0) + v);
  }
  return { months, total: finish(total), categories: [...categories].sort() };
}

// ------------------------------------------------------------------
// l. Installment collection
// ------------------------------------------------------------------

export interface CollectionRow {
  month: string;
  dueCount: number;
  due: number;
  collected: number;
  receipts: number;
  lateFees: number;
  rate: number;
  stillOverdue: number;
}

/** Per month: installments due, collected against installments, late fees charged, still overdue. */
export function installmentCollection(data: ShowroomData, d: Derived, f: Filters): { rows: CollectionRow[]; total: CollectionRow } {
  const map = new Map<string, CollectionRow>();
  const row = (day: string) => {
    const m = monthKey(day);
    if (!map.has(m)) map.set(m, { month: m, dueCount: 0, due: 0, collected: 0, receipts: 0, lateFees: 0, rate: 0, stillOverdue: 0 });
    return map.get(m)!;
  };
  const activeSale = (saleId: string) => {
    const s = d.saleById.get(saleId);
    return s && s.status !== 'returned' && s.status !== 'cancelled' && branchOk(s.branchId, f.branch) ? s : undefined;
  };
  for (const i of data.installments) {
    // The cheap date test first: most installments are outside the range.
    if (i.isDeleted || !inRange(i.dueDate, f.range) || !activeSale(i.saleId)) continue;
    const r = row(i.dueDate);
    r.dueCount += 1;
    r.due += i.amount;
    const fin = d.instFin.get(i.id);
    if (fin?.state === 'overdue') r.stillOverdue += fin.remaining;
  }
  for (const fee of lateFeeLines(d)) {
    if (!inRange(fee.day, f.range)) continue;
    const i = d.installmentById.get(fee.sourceId);
    if (i && activeSale(i.saleId)) row(fee.day).lateFees += fee.debit;
  }
  const countsInst = (id: string | undefined) => {
    const i = id ? d.installmentById.get(id) : undefined;
    return !!i && !!activeSale(i.saleId);
  };
  for (const list of daysOf(d.paymentsByDay, f.range?.from, f.range?.to)) for (const p of list) {
    if (p.reversalOfId || p.direction !== 'in' || p.partyType !== 'customer' || d.reversedIds.has(p.id)) continue;
    const day = dayOf(p.date);
    const amt = (p.allocations || []).filter((a) => countsInst(a.installmentId)).reduce((t, a) => t + a.amount, 0);
    if (amt <= 0) continue;
    const r = row(day);
    r.collected += amt;
    r.receipts += 1;
  }
  const rows = [...map.values()]
    .map((r) => ({
      ...r,
      due: round2(r.due),
      collected: round2(r.collected),
      lateFees: round2(r.lateFees),
      stillOverdue: round2(r.stillOverdue),
      rate: r.due > 0 ? round2((r.collected / r.due) * 100) : 0,
    }))
    .sort((a, b) => cmpText(a.month, b.month));
  const total: CollectionRow = {
    month: 'Total',
    dueCount: rows.reduce((t, r) => t + r.dueCount, 0),
    due: sum(rows.map((r) => r.due)),
    collected: sum(rows.map((r) => r.collected)),
    receipts: rows.reduce((t, r) => t + r.receipts, 0),
    lateFees: sum(rows.map((r) => r.lateFees)),
    stillOverdue: sum(rows.map((r) => r.stillOverdue)),
    rate: 0,
  };
  total.rate = total.due > 0 ? round2((total.collected / total.due) * 100) : 0;
  return { rows, total };
}

// ------------------------------------------------------------------
// m. Warranty expiry
// ------------------------------------------------------------------

export interface WarrantyExpiryRow {
  key: string;
  saleId: string;
  saleNumber: string;
  customerId: string;
  customer: string;
  phone: string;
  unitId: string;
  model: string;
  chassisNo: string;
  part: string;
  start: string;
  end: string;
  daysLeft: number;
  km?: number;
}

/** Sold scooters whose warranty on a part ends within `withinDays` (already expired ones are left out). */
export function warrantyExpiry(data: ShowroomData, d: Derived, opts: { today?: string; withinDays: number; branch?: string }): WarrantyExpiryRow[] {
  const today = opts.today || todayStr();
  const rows: WarrantyExpiryRow[] = [];
  // A warranty that started before this day has ended already: those sales are skipped unread.
  let longest = 0;
  for (const m of d.modelById.values()) for (const w of m.warranty || []) longest = Math.max(longest, (w.months || 0) + (w.extraMonths || 0));
  const oldest = addDays(addPeriods(today, -longest, 'monthly'), -3);
  for (const s of data.sales) {
    if (s.isDeleted || (s.status !== 'open' && s.status !== 'paid') || !branchOk(s.branchId, opts.branch)) continue;
    const began = s.deliveredAt || s.date;
    if (!began || began.slice(0, 10) < oldest) continue;
    const start = dayOf(began);
    const c = d.customerById.get(s.customerId);
    for (const l of s.lines) {
      if (l.kind !== 'unit' || !l.unitId) continue;
      const u = d.unitById.get(l.unitId);
      if (!u || u.saleId !== s.id) continue;
      const m = d.modelById.get(u.modelId);
      for (const w of warrantyLines(m, start, today)) {
        if (w.daysLeft === undefined || w.daysLeft < 0 || w.daysLeft > opts.withinDays) continue;
        rows.push({
          key: `${s.id}:${l.id}:${w.part}`,
          saleId: s.id,
          saleNumber: s.number,
          customerId: s.customerId,
          customer: c?.name || '-',
          phone: c?.phone || '',
          unitId: u.id,
          model: modelName(m),
          chassisNo: u.chassisNo,
          part: w.part,
          start,
          end: w.end!,
          daysLeft: w.daysLeft,
          km: w.km,
        });
      }
    }
  }
  return rows.sort((a, b) => a.daysLeft - b.daysLeft || cmpText(a.key, b.key));
}

// ------------------------------------------------------------------
// Dashboard
// ------------------------------------------------------------------

export interface DashboardStats {
  todaySales: { count: number; value: number; scooters: number };
  todayBookings: { count: number; value: number };
  cashToday: number;
  cashInHand: number;
  bankTotal: number;
  walletTotal: number;
  stockByModel: Array<{ modelId: string; label: string; count: number; booked: number }>;
  stockTotal: number;
  stockCost: number;
  dueToday: { count: number; amount: number };
  overdue: { count: number; amount: number };
  owedToSuppliers: number;
  receivables: number;
  lowStockParts: Array<{ part: Part; qty: number }>;
  pendingRegistrations: number;
  recurringDue: Array<{ item: RecurringExpense; dueDay: string; overdue: boolean }>;
  openBookings: Sale[];
  recentSales: Sale[];
}

export function dashboardStats(data: ShowroomData, d: Derived, opts: { branch?: string; today?: string }): DashboardStats {
  const today = opts.today || todayStr();
  const b = opts.branch;
  const isToday = dayRangeTest(today, today);

  // One pass over the sales: today's sales and bookings, open bookings and the newest few.
  const deliveredToday: Sale[] = [];
  const bookingsToday: Sale[] = [];
  const openBookings: Sale[] = [];
  const RECENT = 8;
  const recent: Sale[] = [];
  const when = (s: Sale) => s.deliveredAt || s.date;
  for (const s of d.salesByRevenueDay.get(today) || []) {
    if (branchOk(s.branchId, b) && isDelivered(s) && s.status !== 'returned') deliveredToday.push(s);
  }
  for (const s of data.sales) {
    if (s.isDeleted || !branchOk(s.branchId, b)) continue;
    // A booking keeps its booking date in `date`; once delivered it also has deliveredAt.
    if ((s.status === 'booked' || !!s.deliveredAt) && isToday(s.date)) bookingsToday.push(s);
    if (s.status === 'booked') openBookings.push(s);
    if (s.status !== 'cancelled' && (recent.length < RECENT || when(s) > when(recent[recent.length - 1]))) {
      // Kept newest first; the list never grows past a few rows.
      let at = recent.length;
      while (at > 0 && when(recent[at - 1]) < when(s)) at--;
      recent.splice(at, 0, s);
      if (recent.length > RECENT) recent.pop();
    }
  }
  openBookings.sort((x, y) => cmpText(x.date, y.date));

  const cashToday = sum(
    (d.paymentsByDay.get(today) || []).filter((p) => p.partyType === 'customer' && branchOk(p.branchId, b)).map(paymentCashEffect)
  );

  const accounts = live(data.accounts).filter((a) => a.isActive !== false && branchOk(a.branchId, b));
  const bal = (type: string) => sum(accounts.filter((a) => a.type === type).map((a) => d.accountBalance.get(a.id) || 0));

  const stockMap = new Map<string, { modelId: string; label: string; count: number; booked: number }>();
  let stockCost = 0;
  for (const u of live(data.units)) {
    if ((u.status !== 'in_stock' && u.status !== 'booked') || !branchOk(u.branchId, b)) continue;
    let m = stockMap.get(u.modelId);
    if (!m) {
      m = { modelId: u.modelId, label: modelName(d.modelById.get(u.modelId)), count: 0, booked: 0 };
      stockMap.set(u.modelId, m);
    }
    if (u.status === 'booked') m.booked += 1;
    else {
      m.count += 1;
      stockCost += d.unitCost.get(u.id)?.total ?? u.purchaseCost;
    }
  }
  const stockByModel = [...stockMap.values()].sort((a, b2) => b2.count - a.count || cmpName(a.label, b2.label));

  const dueToday = { count: 0, amount: 0 };
  const overdue = { count: 0, amount: 0 };
  // Only installments with something left to pay, not every installment ever made.
  for (const i of d.openInstallments.values()) {
    const s = d.saleById.get(i.saleId);
    if (!s || !branchOk(s.branchId, b)) continue;
    const f = d.instFin.get(i.id);
    if (!f || f.remaining <= 0.5) continue;
    if (f.state === 'due_today') {
      dueToday.count += 1;
      dueToday.amount += f.remaining;
    } else if (f.state === 'overdue') {
      overdue.count += 1;
      overdue.amount += f.remaining;
    }
  }

  const month = monthKey(today);
  const recurringDue = live(data.recurring_expenses)
    .filter((r) => r.isActive && r.lastPostedMonth !== month && branchOk(r.branchId, b))
    .map((item) => {
      const dueDay = `${month}-${String(Math.min(28, Math.max(1, item.dayOfMonth || 1))).padStart(2, '0')}`;
      return { item, dueDay, overdue: dueDay <= today };
    })
    .sort((a, b2) => cmpText(a.dueDay, b2.dueDay));

  return {
    todaySales: {
      count: deliveredToday.length,
      value: sum(deliveredToday.map((s) => s.total)),
      scooters: deliveredToday.reduce((t, s) => t + s.lines.filter((l) => l.kind === 'unit').length, 0),
    },
    todayBookings: { count: bookingsToday.length, value: sum(bookingsToday.map((s) => s.total)) },
    cashToday,
    cashInHand: bal('cash'),
    bankTotal: bal('bank'),
    walletTotal: bal('wallet'),
    stockByModel,
    stockTotal: stockByModel.reduce((t, m) => t + m.count, 0),
    stockCost: round2(stockCost),
    dueToday: { count: dueToday.count, amount: round2(dueToday.amount) },
    overdue: { count: overdue.count, amount: round2(overdue.amount) },
    owedToSuppliers: sum([...d.supplierBalance.values()].filter((v) => v > 0)),
    receivables: sum(
      [...d.customerBalance]
        .filter(([id, bal]) => bal > 0 && branchOk(d.customerById.get(id)?.branchId, b) && d.customerById.has(id))
        .map(([, bal]) => bal)
    ),
    lowStockParts: live(data.parts)
      .filter((p) => p.isActive !== false)
      .map((part) => ({ part, qty: d.partQty.get(part.id) || 0 }))
      .filter((x) => x.qty <= (x.part.minQty || 0))
      .sort((a, b2) => a.qty - b2.qty),
    pendingRegistrations: live(data.registrations).filter((r) => {
      const s = d.saleById.get(r.saleId);
      return r.status !== 'handed' && s && s.status !== 'returned' && s.status !== 'cancelled' && branchOk(s.branchId, b);
    }).length,
    recurringDue,
    openBookings,
    recentSales: recent,
  };
}
