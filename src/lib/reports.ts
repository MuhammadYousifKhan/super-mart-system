import type {
  Category,
  Customer,
  CustomerTransaction,
  Expense,
  ExpenseCategory,
  Order,
  OrderItem,
  Product,
  Staff,
  Supplier,
  SupplierPurchase,
} from '@/types/pos';
import { getOrderBreakdown } from '@/lib/orderMath';
import { parseLocalDate, toLocalISODate, todayLocal } from '@/lib/dates';
import { isExchangeOrder } from '@/lib/exchange';
import { customerEntryKind, isCreditReversal } from '@/lib/ledger';
import { lineGross, unitShort } from '@/lib/quantity';

export { isCreditReversal };

/** Inclusive range of local calendar days, as YYYY-MM-DD. */
export interface DateRange {
  from: string;
  to: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Local calendar day of an ISO timestamp (or a YYYY-MM-DD date, returned as is). */
export function dayOf(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return toLocalISODate(new Date(value));
}

export const inRange = (day: string, range: DateRange) => day >= range.from && day <= range.to;

export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((parseLocalDate(toDay).getTime() - parseLocalDate(fromDay).getTime()) / 86400000);
}

// ---------------------------------------------------------------------------
// Sales & profit
// ---------------------------------------------------------------------------

export interface ProfitRow {
  key: string;
  label: string;
  orders: number;
  quantity: number;
  sales: number;
  cost: number;
  profit: number;
  /** Profit as a percentage of sales. */
  margin: number;
}

export interface PaymentRow {
  method: string;
  orders: number;
  amount: number;
}

/**
 * Exchanges/returns (see Order.originalOrderId) are counted on the day they happened: their money,
 * tax, cost and quantities go into every figure below (a refund lowers net sales, puts the cost
 * back and takes the units off items sold), but they are not sale bills, so `orders`,
 * `averageBill` and the "Bills" counts in the rows only count normal sales.
 */
export interface SalesProfitReport {
  /** Sale bills, not counting exchanges/returns. */
  orders: number;
  /** Units sold less units returned. */
  itemsSold: number;
  /** Item prices x quantity, before discounts, less the price of goods returned. */
  grossSales: number;
  /** Discounts given, less the discount that was on goods returned. */
  discounts: number;
  /** Sales after discounts and returns, before tax and card fees. Profit is measured against this. */
  netSales: number;
  tax: number;
  cardFees: number;
  /** What customers were billed in total (net sales + tax + card fees), less money refunded on exchanges. */
  billed: number;
  cost: number;
  profit: number;
  margin: number;
  /** Average sale bill (exchanges are left out). */
  averageBill: number;
  /** Exchanges/returns in the period, not counting cancelled ones. */
  exchanges: number;
  /**
   * What customers had paid for the goods they brought back in the period, before tax (after their
   * discounts). Already taken off net sales; shown on its own so returns are visible.
   */
  returnsNet: number;
  /** Units brought back on exchanges/returns, taken off itemsSold. A loose return counts once here and isn't taken off. */
  returnedItems: number;
  /** Cancelled sale bills. A cancelled exchange is simply ignored and not counted here. */
  cancelledOrders: number;
  cancelledAmount: number;
  /** Credit given on account in the period (bills paid by credit), less exchange refunds put back on account. */
  creditSales: number;
  /** Money customers paid against their credit in the period. */
  creditRecovered: number;
  creditRecoveredByMethod: PaymentRow[];
  /** Sale lines from before cost tracking, priced at today's product cost. */
  estimatedCostLines: number;
  /** Sale lines whose product no longer exists, so no cost is known (counted as 0). */
  missingCostLines: number;
  byPayment: PaymentRow[];
  byDay: ProfitRow[];
  byProduct: ProfitRow[];
  byCategory: ProfitRow[];
  byCashier: ProfitRow[];
}

type Acc = { label: string; orders: Set<string>; quantity: number; sales: number; cost: number };

/** `orderId` is null for an exchange, which adds its money and quantities but is not a bill. */
function addTo(map: Map<string, Acc>, key: string, label: string, orderId: string | null, qty: number, sales: number, cost: number) {
  let acc = map.get(key);
  if (!acc) {
    acc = { label, orders: new Set(), quantity: 0, sales: 0, cost: 0 };
    map.set(key, acc);
  }
  if (orderId) acc.orders.add(orderId);
  acc.quantity += qty;
  acc.sales += sales;
  acc.cost += cost;
}

function toRows(map: Map<string, Acc>): ProfitRow[] {
  return [...map.entries()].map(([key, a]) => {
    const sales = round2(a.sales);
    const cost = round2(a.cost);
    const profit = round2(sales - cost);
    return {
      key,
      label: a.label,
      orders: a.orders.size,
      quantity: Math.round(a.quantity * 1000) / 1000,
      sales,
      cost,
      profit,
      margin: sales > 0 ? round2((profit / sales) * 100) : 0,
    };
  });
}

export function paymentLabel(order: Pick<Order, 'paymentMethod' | 'transferType'>): string {
  const method = order.paymentMethod.charAt(0).toUpperCase() + order.paymentMethod.slice(1);
  return order.transferType ? `${method} (${order.transferType})` : method;
}

export function buildSalesProfitReport(args: {
  range: DateRange;
  orders: Order[];
  orderItems: OrderItem[];
  products: Product[];
  categories: Category[];
  customerTransactions: CustomerTransaction[];
}): SalesProfitReport {
  const { range, orders, orderItems, products, categories, customerTransactions } = args;

  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const item of orderItems) {
    const list = itemsByOrder.get(item.orderId);
    if (list) list.push(item);
    else itemsByOrder.set(item.orderId, [item]);
  }
  const productById = new Map(products.map((p) => [p.id, p]));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  const byDay = new Map<string, Acc>();
  const byProduct = new Map<string, Acc>();
  const byCategory = new Map<string, Acc>();
  const byCashier = new Map<string, Acc>();
  const byPayment = new Map<string, PaymentRow>();

  let count = 0;
  let saleBilled = 0;
  let exchanges = 0;
  let returnsNet = 0;
  let returnedItems = 0;
  let itemsSold = 0;
  let grossSales = 0;
  let discounts = 0;
  let netSales = 0;
  let tax = 0;
  let cardFees = 0;
  let billed = 0;
  let cost = 0;
  let cancelledOrders = 0;
  let cancelledAmount = 0;
  let creditSales = 0;
  let estimatedCostLines = 0;
  let missingCostLines = 0;

  for (const order of orders) {
    const day = dayOf(order.createdAt);
    if (!inRange(day, range)) continue;
    const exchange = isExchangeOrder(order);
    if (order.status === 'refunded') {
      // A cancelled exchange never happened as far as the figures go; it is not a cancelled bill.
      if (!exchange) {
        cancelledOrders += 1;
        cancelledAmount += order.totalAmount;
      }
      continue;
    }

    const items = itemsByOrder.get(order.id) || [];
    const breakdown = getOrderBreakdown(order, items);
    // Bills are counted per sale; an exchange only moves money and goods.
    const billId = exchange ? null : order.id;
    if (exchange) exchanges += 1;
    else {
      count += 1;
      saleBilled += order.totalAmount;
    }
    grossSales += breakdown.subtotal;
    discounts += breakdown.discount;
    netSales += breakdown.taxable;
    tax += order.taxAmount;
    cardFees += breakdown.cardFee;
    billed += order.totalAmount;
    if (order.paymentMethod === 'credit') creditSales += order.totalAmount;

    const payKey = paymentLabel(order);
    const pay = byPayment.get(payKey) || { method: payKey, orders: 0, amount: 0 };
    if (!exchange) pay.orders += 1;
    pay.amount += order.totalAmount;
    byPayment.set(payKey, pay);

    // Spread the cart-wide discount over the lines, so per-product sales add up to net sales.
    // An exchange has no cart-wide discount (every line already carries its full discount) and its
    // lines can net to zero or less, so they are taken as they are.
    const lineNets = items.map((i) => lineGross(i.unitPriceAtSale, i.quantity) - i.discountAmount);
    const sumNets = lineNets.reduce((s, n) => s + n, 0);
    const factor = exchange ? 1 : sumNets > 0 ? breakdown.taxable / sumNets : 0;

    let orderCost = 0;
    items.forEach((item, idx) => {
      const product = item.isCustom ? undefined : productById.get(item.productId);
      let unitCost = item.unitCostAtSale;
      if (unitCost === undefined || unitCost === null) {
        if (product) {
          unitCost = product.costPrice;
          estimatedCostLines += 1;
        } else {
          unitCost = 0;
          missingCostLines += 1;
        }
      }
      const lineCost = unitCost * item.quantity;
      const lineSales = lineNets[idx] * factor;
      orderCost += lineCost;
      // Item counts are in pieces. A loose sale (500 g of sugar) is one item, and part of it coming
      // back later doesn't take a whole item off; it still counts once as an item brought back.
      const loose = !!item.unitName || !Number.isInteger(item.quantity);
      const pieces = loose ? (item.quantity > 0 ? 1 : 0) : item.quantity;
      itemsSold += pieces;
      if (exchange && item.quantity < 0) {
        returnedItems += loose ? 1 : -item.quantity;
        returnsNet -= lineSales;
      }

      if (item.isCustom) {
        // Items not in the system have no product or category; each description is its own row.
        const name = item.productName.trim();
        addTo(byProduct, `custom:${name.toLowerCase()}`, `${name} (not in system)`, billId, item.quantity, lineSales, lineCost);
        addTo(byCategory, 'custom', 'Items not in system', billId, pieces, lineSales, lineCost);
        return;
      }
      // Loose goods show their unit, so the quantity column reads as kilograms (or litres).
      const productLabel = item.unitName ? `${item.productName} (${unitShort(item.unitName)})` : item.productName;
      addTo(byProduct, item.productId || item.productName, productLabel, billId, item.quantity, lineSales, lineCost);
      const catId = product?.categoryId || '';
      addTo(byCategory, catId || 'none', categoryName.get(catId) || 'Uncategorised', billId, pieces, lineSales, lineCost);
    });

    cost += orderCost;
    addTo(byDay, day, day, billId, 0, breakdown.taxable, orderCost);
    addTo(byCashier, order.cashierId || order.cashierName, order.cashierName || 'Unknown', billId, 0, breakdown.taxable, orderCost);
  }

  // Credit recovered: real customer payments, not reversals of cancelled credit bills and not
  // manual balance adjustments (no money changed hands).
  const recoveredByMethod = new Map<string, PaymentRow>();
  let creditRecovered = 0;
  for (const t of customerTransactions) {
    if (t.type !== 'payment' || t.isAdjustment || isCreditReversal(t) || !inRange(dayOf(t.createdAt), range)) continue;
    creditRecovered += t.amount;
    const key = t.paymentMethod === 'card' ? 'Card' : 'Cash';
    const row = recoveredByMethod.get(key) || { method: key, orders: 0, amount: 0 };
    row.orders += 1;
    row.amount += t.amount;
    recoveredByMethod.set(key, row);
  }

  netSales = round2(netSales);
  cost = round2(cost);
  const profit = round2(netSales - cost);

  const byDesc = (a: ProfitRow, b: ProfitRow) => b.sales - a.sales;
  return {
    orders: count,
    itemsSold: round2(itemsSold),
    grossSales: round2(grossSales),
    discounts: round2(discounts),
    netSales,
    tax: round2(tax),
    cardFees: round2(cardFees),
    billed: round2(billed),
    cost,
    profit,
    margin: netSales > 0 ? round2((profit / netSales) * 100) : 0,
    averageBill: count > 0 ? round2(saleBilled / count) : 0,
    exchanges,
    returnsNet: round2(returnsNet),
    returnedItems: round2(returnedItems),
    cancelledOrders,
    cancelledAmount: round2(cancelledAmount),
    creditSales: round2(creditSales),
    creditRecovered: round2(creditRecovered),
    creditRecoveredByMethod: [...recoveredByMethod.values()].map((r) => ({ ...r, amount: round2(r.amount) })),
    estimatedCostLines,
    missingCostLines,
    byPayment: [...byPayment.values()].map((r) => ({ ...r, amount: round2(r.amount) })).sort((a, b) => b.amount - a.amount),
    byDay: toRows(byDay).sort((a, b) => a.key.localeCompare(b.key)),
    byProduct: toRows(byProduct).sort(byDesc),
    byCategory: toRows(byCategory).sort(byDesc),
    byCashier: toRows(byCashier).sort(byDesc),
  };
}

// ---------------------------------------------------------------------------
// Ledgers (customer and supplier share the same shape)
// ---------------------------------------------------------------------------

export interface LedgerEntry {
  id: string;
  /** Local day, YYYY-MM-DD. */
  date: string;
  /** Exact time when known, for ordering entries on the same day. */
  timestamp: string;
  kind: string;
  description: string;
  /** Increases the balance (credit sale / supplier invoice). */
  debit: number;
  /** Decreases the balance (payment / reversal). */
  credit: number;
  balance: number;
}

export interface Ledger {
  opening: number;
  entries: LedgerEntry[];
  totalDebit: number;
  totalCredit: number;
  closing: number;
}

function buildLedger(all: Omit<LedgerEntry, 'balance'>[], range: DateRange): Ledger {
  const sorted = [...all].sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));
  let balance = 0;
  let opening = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const entries: LedgerEntry[] = [];
  for (const e of sorted) {
    if (e.date > range.to) break;
    balance = round2(balance + e.debit - e.credit);
    if (e.date < range.from) {
      opening = balance;
      continue;
    }
    totalDebit += e.debit;
    totalCredit += e.credit;
    entries.push({ ...e, balance });
  }
  return { opening, entries, totalDebit: round2(totalDebit), totalCredit: round2(totalCredit), closing: balance };
}

export function buildCustomerLedger(customerId: string, transactions: CustomerTransaction[], range: DateRange): Ledger {
  return buildLedger(
    transactions
      .filter((t) => t.customerId === customerId)
      .map((t) => {
        const entryKind = customerEntryKind(t);
        const kind =
          entryKind === 'Payment'
            ? `Payment${t.paymentMethod ? ` (${t.paymentMethod})` : ''}`
            : entryKind === 'Credit reversal'
              ? 'Reversal'
              : entryKind;
        return {
          id: t.id,
          date: dayOf(t.createdAt),
          timestamp: t.createdAt,
          kind,
          description: t.description || '',
          debit: t.type === 'credit' ? t.amount : 0,
          credit: t.type === 'payment' ? t.amount : 0,
        };
      }),
    range
  );
}

export function buildSupplierLedger(supplierId: string, purchases: SupplierPurchase[], range: DateRange): Ledger {
  return buildLedger(
    purchases
      .filter((p) => p.supplierId === supplierId)
      .map((p) => ({
        id: p.id,
        date: dayOf(p.purchaseDate || p.createdAt),
        timestamp: p.createdAt,
        kind: p.amount >= 0 ? 'Purchase' : 'Payment',
        description: [p.description, p.invoiceNumber ? `Inv ${p.invoiceNumber}` : ''].filter(Boolean).join(' - '),
        debit: p.amount >= 0 ? p.amount : 0,
        credit: p.amount < 0 ? -p.amount : 0,
      })),
    range
  );
}

// ---------------------------------------------------------------------------
// Customer outstanding (bakaya) with ageing
// ---------------------------------------------------------------------------

export interface OutstandingRow {
  id: string;
  name: string;
  phone: string;
  totalCredit: number;
  totalPaid: number;
  balance: number;
  /** Unpaid credit split by how old it is, oldest credit paid off first. */
  age0to30: number;
  age31to60: number;
  age61to90: number;
  age90plus: number;
  lastCreditDate: string;
  lastPaymentDate: string;
  /** Days since the last payment, or since the first unpaid credit if never paid. */
  daysSincePayment: number | null;
}

export function buildCustomerOutstanding(
  customers: Customer[],
  transactions: CustomerTransaction[],
  today: string = todayLocal()
): OutstandingRow[] {
  const byCustomer = new Map<string, CustomerTransaction[]>();
  for (const t of transactions) {
    const list = byCustomer.get(t.customerId);
    if (list) list.push(t);
    else byCustomer.set(t.customerId, [t]);
  }

  const rows: OutstandingRow[] = [];
  for (const c of customers) {
    if (!(c.balance > 0.5)) continue;
    const txs = (byCustomer.get(c.id) || []).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    // First-in, first-out: each payment pays off the oldest credit still open.
    const open: { day: string; remaining: number }[] = [];
    let lastCreditDate = '';
    let lastPaymentDate = '';
    for (const t of txs) {
      const day = dayOf(t.createdAt);
      if (t.type === 'credit') {
        open.push({ day, remaining: t.amount });
        lastCreditDate = day;
      } else {
        // A debit adjustment lowers what is owed like a payment, but no money came in.
        if (!isCreditReversal(t) && !t.isAdjustment) lastPaymentDate = day;
        let left = t.amount;
        while (left > 0 && open.length > 0) {
          const take = Math.min(left, open[0].remaining);
          open[0].remaining -= take;
          left -= take;
          if (open[0].remaining <= 0.0001) open.shift();
        }
      }
    }

    const ages = [0, 0, 0, 0];
    for (const o of open) {
      const age = daysBetween(o.day, today);
      ages[age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3] += o.remaining;
    }
    // Balance with no matching credit entry (e.g. an opening balance entered directly) is of unknown age.
    const unmatched = c.balance - ages.reduce((s, a) => s + a, 0);
    if (unmatched > 0.5) ages[3] += unmatched;

    const since = lastPaymentDate || open[0]?.day || '';
    rows.push({
      id: c.id,
      name: c.name,
      phone: c.phone || '',
      totalCredit: round2(c.totalCredit),
      totalPaid: round2(c.totalPaid),
      balance: round2(c.balance),
      age0to30: round2(ages[0]),
      age31to60: round2(ages[1]),
      age61to90: round2(ages[2]),
      age90plus: round2(ages[3]),
      lastCreditDate,
      lastPaymentDate,
      daysSincePayment: since ? daysBetween(since, today) : null,
    });
  }
  return rows.sort((a, b) => b.balance - a.balance);
}

export interface CustomerPaymentRow {
  id: string;
  date: string;
  customer: string;
  method: string;
  description: string;
  amount: number;
}

export function buildCustomerPayments(
  customers: Customer[],
  transactions: CustomerTransaction[],
  range: DateRange
): CustomerPaymentRow[] {
  const names = new Map(customers.map((c) => [c.id, c.name]));
  return transactions
    .filter((t) => t.type === 'payment' && !t.isAdjustment && !isCreditReversal(t) && inRange(dayOf(t.createdAt), range))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((t) => ({
      id: t.id,
      date: dayOf(t.createdAt),
      customer: names.get(t.customerId) || 'Deleted customer',
      method: t.paymentMethod === 'card' ? 'Card' : 'Cash',
      description: t.description || '',
      amount: t.amount,
    }));
}

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

export interface PayableRow {
  id: string;
  name: string;
  phone: string;
  totalPurchased: number;
  totalPaid: number;
  balance: number;
  purchasedInPeriod: number;
  paidInPeriod: number;
  lastPurchaseDate: string;
  lastPaymentDate: string;
}

export function buildSupplierPayables(suppliers: Supplier[], purchases: SupplierPurchase[], range: DateRange): PayableRow[] {
  const rows = new Map<string, PayableRow>(
    suppliers.map((s) => [
      s.id,
      {
        id: s.id,
        name: s.name,
        phone: s.phone || '',
        totalPurchased: round2(s.totalPurchased),
        totalPaid: round2(s.totalPaid),
        balance: round2(s.balance),
        purchasedInPeriod: 0,
        paidInPeriod: 0,
        lastPurchaseDate: '',
        lastPaymentDate: '',
      },
    ])
  );
  for (const p of purchases) {
    const row = rows.get(p.supplierId);
    if (!row) continue;
    const day = dayOf(p.purchaseDate || p.createdAt);
    if (p.amount >= 0) {
      if (day > row.lastPurchaseDate) row.lastPurchaseDate = day;
      if (inRange(day, range)) row.purchasedInPeriod = round2(row.purchasedInPeriod + p.amount);
    } else {
      if (day > row.lastPaymentDate) row.lastPaymentDate = day;
      if (inRange(day, range)) row.paidInPeriod = round2(row.paidInPeriod - p.amount);
    }
  }
  return [...rows.values()].sort((a, b) => b.balance - a.balance);
}

export interface SupplierPaymentRow {
  id: string;
  date: string;
  supplier: string;
  description: string;
  invoice: string;
  amount: number;
}

export function buildSupplierPayments(suppliers: Supplier[], purchases: SupplierPurchase[], range: DateRange): SupplierPaymentRow[] {
  const names = new Map(suppliers.map((s) => [s.id, s.name]));
  return purchases
    .filter((p) => p.amount < 0 && inRange(dayOf(p.purchaseDate || p.createdAt), range))
    .map((p) => ({
      id: p.id,
      date: dayOf(p.purchaseDate || p.createdAt),
      supplier: names.get(p.supplierId) || 'Deleted supplier',
      description: p.description || '',
      invoice: p.invoiceNumber || '',
      amount: round2(-p.amount),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// ---------------------------------------------------------------------------
// Stock
// ---------------------------------------------------------------------------

export type StockStatus = 'out' | 'low' | 'ok';
export type ExpiryStatus = 'expired' | 'expiring' | null;

export interface StockRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  stock: number;
  costPrice: number;
  sellingPrice: number;
  costValue: number;
  retailValue: number;
  status: StockStatus;
  expiryDate: string;
  daysToExpiry: number | null;
  expiry: ExpiryStatus;
  /** Units sold in the last `slowDays` days, less units returned in that time (never below 0). */
  soldRecently: number;
  lastSoldDate: string;
}

export interface StockReport {
  rows: StockRow[];
  costValue: number;
  retailValue: number;
  lowCount: number;
  outCount: number;
  expiringCount: number;
  expiredCount: number;
  slowCount: number;
}

export function buildStockReport(args: {
  products: Product[];
  categories: Category[];
  orders: Order[];
  orderItems: OrderItem[];
  slowDays: number;
  expiryDays: number;
  today?: string;
}): StockReport {
  const { products, categories, orders, orderItems, slowDays, expiryDays } = args;
  const today = args.today || todayLocal();
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const orderDay = new Map<string, string>();
  for (const o of orders) if (o.status !== 'refunded') orderDay.set(o.id, dayOf(o.createdAt));

  // Units sold per product in the window, less units returned in it (returned lines have a
  // negative quantity). Goods coming back are not a sale, so they never set "last sold".
  const recent = new Map<string, number>();
  const lastSold = new Map<string, string>();
  for (const item of orderItems) {
    const day = orderDay.get(item.orderId);
    if (!day) continue;
    if (item.quantity > 0 && day > (lastSold.get(item.productId) || '')) lastSold.set(item.productId, day);
    if (daysBetween(day, today) < slowDays) recent.set(item.productId, (recent.get(item.productId) || 0) + item.quantity);
  }

  let costValue = 0;
  let retailValue = 0;
  let lowCount = 0;
  let outCount = 0;
  let expiringCount = 0;
  let expiredCount = 0;
  let slowCount = 0;

  const rows = products.map((p): StockRow => {
    const units = Math.max(p.stockQuantity, 0);
    const status: StockStatus = p.stockQuantity <= 0 ? 'out' : p.stockQuantity <= p.lowStockThreshold ? 'low' : 'ok';
    const daysToExpiry = p.expiryDate ? daysBetween(today, dayOf(p.expiryDate)) : null;
    const expiry: ExpiryStatus =
      daysToExpiry === null || units === 0 ? null : daysToExpiry < 0 ? 'expired' : daysToExpiry <= expiryDays ? 'expiring' : null;
    // A return of something sold before the window can leave the net below zero: that is still "not sold".
    const soldRecently = Math.max(Math.round((recent.get(p.id) || 0) * 1000) / 1000, 0);

    costValue += units * p.costPrice;
    retailValue += units * p.sellingPrice;
    if (status === 'out') outCount += 1;
    if (status === 'low') lowCount += 1;
    if (expiry === 'expired') expiredCount += 1;
    if (expiry === 'expiring') expiringCount += 1;
    if (units > 0 && soldRecently === 0) slowCount += 1;

    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: categoryName.get(p.categoryId) || 'Uncategorised',
      stock: p.stockQuantity,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      costValue: round2(units * p.costPrice),
      retailValue: round2(units * p.sellingPrice),
      status,
      expiryDate: p.expiryDate ? dayOf(p.expiryDate) : '',
      daysToExpiry,
      expiry,
      soldRecently,
      lastSoldDate: lastSold.get(p.id) || '',
    };
  });

  return {
    rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
    costValue: round2(costValue),
    retailValue: round2(retailValue),
    lowCount,
    outCount,
    expiringCount,
    expiredCount,
    slowCount,
  };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export interface ExpenseGroupRow {
  key: string;
  label: string;
  count: number;
  amount: number;
  /** Share of all expenses in the period, in percent. */
  share: number;
}

export interface ExpenseReport {
  total: number;
  count: number;
  /** Salaries, wages, advances and bonuses (expenses linked to a staff member). */
  staffPay: number;
  byCategory: ExpenseGroupRow[];
  byStaff: ExpenseGroupRow[];
  /** Every expense in the period, newest first. */
  list: Expense[];
}

/** Expenses in a period (by expense date), totalled by category and by staff member. */
export function buildExpenseReport(args: {
  range: DateRange;
  expenses: Expense[];
  categories: ExpenseCategory[];
  staff: Staff[];
}): ExpenseReport {
  const { range, expenses, categories, staff } = args;
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const staffName = new Map(staff.map((s) => [s.id, s.name]));
  const list = expenses
    .filter((e) => inRange(e.date, range))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const group = (rows: Expense[], keyOf: (e: Expense) => string, labelOf: (e: Expense) => string) => {
    const map = new Map<string, { label: string; count: number; amount: number }>();
    for (const e of rows) {
      const key = keyOf(e);
      const g = map.get(key) || { label: labelOf(e), count: 0, amount: 0 };
      g.count += 1;
      g.amount += e.amount;
      map.set(key, g);
    }
    return map;
  };

  const total = round2(list.reduce((s, e) => s + e.amount, 0));
  const toRowsSorted = (map: Map<string, { label: string; count: number; amount: number }>): ExpenseGroupRow[] =>
    [...map.entries()]
      .map(([key, g]) => ({
        key,
        label: g.label,
        count: g.count,
        amount: round2(g.amount),
        share: total > 0 ? round2((g.amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

  const staffPayments = list.filter((e) => e.staffId || e.staffName);
  return {
    total,
    count: list.length,
    staffPay: round2(staffPayments.reduce((s, e) => s + e.amount, 0)),
    byCategory: toRowsSorted(group(list, (e) => e.categoryId, (e) => categoryName.get(e.categoryId) || 'Deleted category')),
    byStaff: toRowsSorted(
      group(
        staffPayments,
        (e) => e.staffId || `name:${e.staffName}`,
        (e) => (e.staffId ? staffName.get(e.staffId) : undefined) ?? e.staffName ?? 'Staff'
      )
    ),
    list,
  };
}

/** Total of the expenses dated in a period. */
export const expensesInRange = (expenses: Expense[], range: DateRange) =>
  round2(expenses.reduce((s, e) => (inRange(e.date, range) ? s + e.amount : s), 0));
