/**
 * Makes a showroom's worth of data for speed tests: `years` of trading at `salesPerDay`.
 * The numbers are not meant to be realistic money, only realistic in shape and size.
 */
import type {
  AuditEntry,
  Customer,
  Expense,
  Installment,
  Payment,
  PurchaseInvoice,
  Sale,
  ScooterModel,
  ScooterUnit,
  ShowroomData,
} from '@/types/showroom';
import { defaultAccounts, defaultBranch, emptyData } from '@/data/defaults';

export interface GenOptions {
  years: number;
  salesPerDay: number;
  /** The last day of trading (YYYY-MM-DD). */
  today: string;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number, w = 5) => String(n).padStart(w, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;

/** The data, plus the activity log (which the app keeps on disk, not in memory). */
export type GeneratedData = ShowroomData & { audit_log: AuditEntry[] };

export function generate(opts: GenOptions): GeneratedData {
  const rand = rng(42);
  const data: GeneratedData = { ...emptyData(), audit_log: [] };
  const branch = defaultBranch();
  const accounts = defaultAccounts();
  data.branches.push(branch);
  data.accounts.push(...accounts);
  const [y, m, d] = opts.today.split('-').map(Number);
  const end = new Date(y, m - 1, d, 12);
  const days = Math.round(opts.years * 365);
  const start = new Date(end.getTime() - days * 86400000);
  const t0 = start.toISOString();
  const base = (id: string, at = t0) => ({ id, createdAt: at, updatedAt: at });
  const user = { userId: 'u1', userName: 'Bench User' };

  for (let i = 0; i < 120; i++) {
    const model: ScooterModel = {
      ...base(`m${i}`),
      brand: `Brand${i % 12}`,
      name: `Model ${i}`,
      category: 'Scooter',
      batteriesPerScooter: 1,
      warranty: [
        { part: 'Motor', months: 24 },
        { part: 'Battery', months: 12, extraMonths: 3, km: 15000 },
      ],
      salePrice: 200000 + i * 1000,
      colors: ['Red', 'Black', 'White'],
      isActive: true,
    };
    data.models.push(model);
  }
  for (let i = 0; i < 1500; i++) {
    data.parts.push({
      ...base(`p${i}`), name: `Part ${i}`, sku: `SKU-${pad(i)}`, category: 'Accessory', unitCost: 500, salePrice: 800,
      minQty: 5, openingQty: 100000, isActive: true,
    });
  }
  for (let i = 0; i < 60; i++) {
    data.suppliers.push({ ...base(`sup${i}`), name: `Supplier ${i}`, phone: '03000000000', openingBalance: 0, isActive: true });
  }

  const audit = (at: string, entity: string, recordId: string, summary: string, after: unknown) => {
    const a: AuditEntry = { ...base(`a${data.audit_log.length}`, at), at, ...user, action: 'create', entity, recordId, summary, after };
    data.audit_log.push(a);
  };

  const totalSales = days * opts.salesPerDay;
  let unitNo = 0;
  let receiptNo = 0;
  let instNo = 0;
  let invoice: PurchaseInvoice | null = null;

  for (let n = 0; n < totalSales; n++) {
    const dayIndex = Math.floor(n / opts.salesPerDay);
    const when = new Date(start.getTime() + dayIndex * 86400000 + (n % opts.salesPerDay) * 1800000);
    const at = when.toISOString();
    const day = ymd(when);

    // A purchase invoice of 20 scooters every 20 sales.
    if (n % 20 === 0) {
      invoice = {
        ...base(`pi${data.purchase_invoices.length}`, at), number: `PI-${pad(data.purchase_invoices.length + 1)}`,
        supplierId: `sup${n % 60}`, date: day, branchId: branch.id, lines: [], extraCosts: [], extraCostsPaidTo: 'supplier',
        subtotal: 0, extraCostTotal: 0, total: 0, status: 'posted', ...user,
      };
      data.purchase_invoices.push(invoice);
    }
    const model = data.models[n % data.models.length];
    const cost = model.salePrice * 0.85;
    const unit: ScooterUnit = {
      ...base(`u${unitNo}`, at), modelId: model.id, motorNo: `MTR${pad(unitNo, 8)}`, chassisNo: `CHS${pad(unitNo, 8)}`,
      batterySerials: [`BAT${pad(unitNo, 8)}`], color: 'Black', year: when.getFullYear(), condition: 'new',
      purchaseCost: cost, extraCost: 500, salePrice: model.salePrice, supplierId: invoice!.supplierId,
      purchaseInvoiceId: invoice!.id, branchId: branch.id, status: 'sold_paid', saleId: `s${n}`, stockInDate: day,
    };
    unitNo++;
    data.units.push(unit);
    invoice!.lines.push({ id: `pl${n}`, kind: 'model', modelId: model.id, description: model.name, qty: 1, unitCost: cost, unitIds: [unit.id] });
    invoice!.subtotal += cost;
    invoice!.total += cost;

    // 7 in 10 sales are to a new customer.
    let customer: Customer;
    if (!data.customers.length || rand() < 0.7) {
      customer = {
        ...base(`c${data.customers.length}`, at), name: `Customer ${data.customers.length}`, phone: `03${pad(data.customers.length, 9)}`,
        cnic: `35202-${pad(data.customers.length, 7)}-1`, openingBalance: 0, branchId: branch.id, isActive: true,
      };
      data.customers.push(customer);
    } else {
      customer = data.customers[Math.floor(rand() * data.customers.length)];
    }

    const onPlan = rand() < 0.5;
    const count = 12;
    const down = onPlan ? Math.round(model.salePrice * 0.3) : model.salePrice;
    const markup = onPlan ? Math.round((model.salePrice - down) * 0.1) : 0;
    const total = model.salePrice + markup;
    const each = onPlan ? Math.floor((total - down) / count) : 0;
    const sale: Sale = {
      ...base(`s${n}`, at), number: `S-${pad(n + 1)}`, date: at, branchId: branch.id, customerId: customer.id,
      salespersonId: `u${n % 4}`, salespersonName: `Sales ${n % 4}`, paymentMode: onPlan ? 'installment' : 'full', status: 'open',
      lines: [
        { id: `l${n}a`, kind: 'unit', unitId: unit.id, modelId: model.id, description: model.name, qty: 1, price: model.salePrice, discount: 0, cost: cost + 500 },
        { id: `l${n}b`, kind: 'part', partId: `p${n % 1500}`, description: 'Helmet', qty: 1, price: 0, discount: 0, cost: 500 },
      ],
      subtotal: model.salePrice, discount: 0, chargesTotal: 0, markupAmount: markup, total, tradeInValue: 0,
      plan: onPlan
        ? {
            price: model.salePrice, downPayment: down, count, frequency: 'monthly', markupPct: 10, markupAmount: markup,
            installmentAmount: each, firstDueDate: day, lateFeeEnabled: false, lateFeeType: 'fixed', lateFeeValue: 0, graceDays: 3,
          }
        : undefined,
    };
    data.sales.push(sale);
    audit(at, 'sales', sale.id, `Sale ${sale.number}`, sale);

    const receipt = (date: Date, amount: number, kind: Payment['kind'], installmentId?: string) => {
      const iso = date.toISOString();
      const p: Payment = {
        ...base(`r${receiptNo}`, iso), receiptNo: `R-${pad(receiptNo + 1)}`, date: iso, branchId: branch.id, ...user,
        direction: 'in', partyType: 'customer', partyId: customer.id, kind, saleId: sale.id, amount,
        splits: [{ method: 'cash', accountId: accounts[0].id, amount }],
        allocations: [{ saleId: sale.id, installmentId, amount }],
      };
      receiptNo++;
      data.payments.push(p);
      audit(iso, 'payments', p.id, `Receipt ${p.receiptNo}`, p);
    };
    receipt(when, down, 'down_payment');

    if (onPlan) {
      for (let k = 0; k < count; k++) {
        const due = new Date(when.getFullYear(), when.getMonth() + k + 1, when.getDate(), 12);
        const amount = k === count - 1 ? total - down - each * (count - 1) : each;
        const inst: Installment = { ...base(`i${instNo}`, at), saleId: sale.id, customerId: customer.id, seq: k + 1, dueDate: ymd(due), amount, lateFee: 0 };
        instNo++;
        data.installments.push(inst);
        // Past installments are paid, except a few customers who fell behind.
        if (due.getTime() <= end.getTime() && !(n % 25 === 0 && k >= 8)) receipt(due, amount, 'installment', inst.id);
      }
    }

    if (n % 2 === 0) {
      const e: Expense = {
        ...base(`e${data.expenses.length}`, at), number: `EX-${pad(data.expenses.length + 1)}`, date: day, category: 'Fuel',
        amount: 1500, accountId: accounts[0].id, method: 'cash', branchId: branch.id, ...user,
      };
      data.expenses.push(e);
      audit(at, 'expenses', e.id, `Expense ${e.number}`, e);
    }
    if (n % 3 === 0) {
      data.registrations.push({
        ...base(`reg${n}`, at), saleId: sale.id, customerId: customer.id, unitId: unit.id, registrationFee: 3000, plateCharge: 1500, status: 'handed',
      });
    }
    if (n % 5 === 0) {
      data.messages.push({ ...base(`msg${n}`, at), channel: 'whatsapp', recipient: customer.phone, customerId: customer.id, text: 'Reminder', status: 'opened', userName: user.userName });
    }
  }
  // The newest 300 scooters are still in stock.
  for (const u of data.units.slice(-300)) {
    u.status = 'in_stock';
    u.saleId = undefined;
  }
  return data;
}

export function sizes(data: object): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(data)) if ((v as unknown[]).length) out[k] = (v as unknown[]).length;
  return out;
}
