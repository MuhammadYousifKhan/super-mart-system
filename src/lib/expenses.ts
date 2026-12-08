import type { Expense, ExpenseCategory, ExpensePaymentMethod, Staff, StaffPayKind } from '@/types/pos';
import { round2 } from '@/lib/quantity';

/** Staff salaries, daily wages, advances and bonuses are recorded in this category. */
export const SALARY_CATEGORY_ID = 'exp-cat-salaries';
/** Fallback category: always there, can't be deleted. */
export const OTHER_EXPENSE_CATEGORY_ID = 'exp-cat-other';

/** Same list and ids as MULTI_PC_SETUP.sql seeds, so a local copy matches the cloud one. */
export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 'exp-cat-rent', name: 'Rent', description: 'Shop rent' },
  { id: 'exp-cat-electricity', name: 'Electricity', description: 'Electricity bill' },
  { id: 'exp-cat-gas', name: 'Gas', description: 'Gas bill' },
  { id: 'exp-cat-water', name: 'Water', description: 'Water bill' },
  { id: 'exp-cat-internet', name: 'Internet & Phone', description: 'Internet and phone bills' },
  { id: 'exp-cat-tea', name: 'Tea & Refreshments', description: 'Tea, water and snacks for the shop' },
  { id: 'exp-cat-transport', name: 'Transport', description: 'Delivery, fuel and fares' },
  { id: 'exp-cat-repairs', name: 'Repairs & Maintenance', description: 'Repairs, cleaning and upkeep' },
  { id: SALARY_CATEGORY_ID, name: 'Salaries & Wages', description: 'Staff salaries, daily wages, advances and bonuses', isSystem: true },
  { id: OTHER_EXPENSE_CATEGORY_ID, name: 'Other', description: 'Anything else', isSystem: true },
].map((c) => ({ ...c, createdAt: '2026-01-01T00:00:00.000Z' }));

export const EXPENSE_PAYMENT_METHODS: Array<{ value: ExpensePaymentMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'Easypaisa' },
];

export const paymentMethodLabel = (method?: string) =>
  EXPENSE_PAYMENT_METHODS.find((m) => m.value === method)?.label ?? (method ? method : '-');

export const PAY_KIND_LABELS: Record<StaffPayKind, string> = {
  salary: 'Salary',
  advance: 'Advance',
  bonus: 'Bonus',
  wage: 'Daily wage',
};

/** YYYY-MM */
export const isValidMonth = (month: string | undefined): month is string =>
  !!month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

export const monthOf = (date: string) => date.slice(0, 7);

/** "Dec 2026" */
export function monthLabel(month: string): string {
  if (!isValidMonth(month)) return month;
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/** The month before/after YYYY-MM. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Number of days in YYYY-MM. */
export const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

/** Default description of a staff payment, e.g. "Salary - Ali (Dec 2026)" or "Daily wage - Asif (6 days)". */
export function staffPaymentDescription(
  name: string,
  kind: StaffPayKind,
  opts: { salaryMonth?: string; daysWorked?: number }
): string {
  if (kind === 'wage') {
    const days = opts.daysWorked ? ` (${opts.daysWorked} day${opts.daysWorked === 1 ? '' : 's'})` : '';
    return `${PAY_KIND_LABELS.wage} - ${name}${days}`;
  }
  return `${PAY_KIND_LABELS[kind]} - ${name}${opts.salaryMonth ? ` (${monthLabel(opts.salaryMonth)})` : ''}`;
}

export interface MonthlyPayStatus {
  /** Salary owed for the month (0 for months before the staff member joined). */
  due: number;
  /** Salary and advances paid for the month. */
  paid: number;
  advances: number;
  bonus: number;
  /** due - paid; negative when more than the salary was paid. */
  remaining: number;
  payments: Expense[];
}

/** Where a monthly-salary staff member stands for one month (YYYY-MM). */
export function monthlyPayStatus(member: Staff, expenses: Expense[], month: string): MonthlyPayStatus {
  const payments = expenses.filter((e) => e.staffId === member.id && e.salaryMonth === month);
  const joinedAfter = member.joiningDate && member.joiningDate.slice(0, 7) > month;
  const due = joinedAfter ? 0 : round2(member.payRate);
  let salary = 0;
  let advances = 0;
  let bonus = 0;
  for (const p of payments) {
    if (p.payKind === 'bonus') bonus += p.amount;
    else if (p.payKind === 'advance') advances += p.amount;
    else salary += p.amount;
  }
  const paid = round2(salary + advances);
  return { due, paid, advances: round2(advances), bonus: round2(bonus), remaining: round2(due - paid), payments };
}

export interface DailyPayStatus {
  /** Days paid for in the month. */
  days: number;
  /** Wages, advances and bonuses paid in the month (by payment date). */
  paid: number;
  payments: Expense[];
}

/** What a daily-wage staff member was paid in a month (by the date of each payment). */
export function dailyPayStatus(member: Staff, expenses: Expense[], month: string): DailyPayStatus {
  const payments = expenses.filter((e) => e.staffId === member.id && (e.salaryMonth ?? monthOf(e.date)) === month);
  return {
    days: round2(payments.reduce((sum, p) => sum + (p.daysWorked || 0), 0)),
    paid: round2(payments.reduce((sum, p) => sum + p.amount, 0)),
    payments,
  };
}

/** Text a search box matches an expense on. */
export function expenseSearchText(e: Expense, categoryName: string, staffName?: string): string {
  return [
    e.description,
    categoryName,
    staffName ?? e.staffName,
    e.payKind ? PAY_KIND_LABELS[e.payKind] : '',
    paymentMethodLabel(e.paymentMethod),
    e.date,
    e.salaryMonth ? monthLabel(e.salaryMonth) : '',
    String(e.amount),
    e.createdByName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

// Database rows.

export const expenseCategoryRow = (c: ExpenseCategory) => ({
  id: c.id,
  name: c.name,
  description: c.description ?? null,
  is_system: !!c.isSystem,
  created_at: c.createdAt,
});

export const staffRow = (s: Staff) => ({
  id: s.id,
  name: s.name,
  phone: s.phone ?? null,
  cnic: s.cnic ?? null,
  designation: s.designation ?? null,
  pay_type: s.payType,
  pay_rate: s.payRate,
  joining_date: s.joiningDate || null,
  is_active: s.isActive,
  notes: s.notes ?? null,
  created_at: s.createdAt,
});

export const expenseRow = (e: Expense) => ({
  id: e.id,
  category_id: e.categoryId,
  amount: e.amount,
  expense_date: e.date,
  description: e.description || null,
  payment_method: e.paymentMethod ?? null,
  staff_id: e.staffId ?? null,
  staff_name: e.staffName ?? null,
  pay_kind: e.payKind ?? null,
  salary_month: e.salaryMonth ?? null,
  days_worked: e.daysWorked ?? null,
  created_by_id: e.createdById ?? null,
  created_by_name: e.createdByName ?? null,
  created_at: e.createdAt,
});
