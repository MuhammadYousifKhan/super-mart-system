import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ReportTable } from '@/components/reports/ReportTable';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_METHOD_LABEL } from '@/lib/showroom/derive';
import { fmtDate, fmtMonth, num, rs } from '@/lib/showroom/format';
import {
  cashBook,
  expenseReport,
  installmentCollection,
  profitAndLoss,
  purchaseRegister,
  warrantyExpiry,
  type CashBookRow,
  type CashDayRow,
  type CollectionRow,
  type DateRange,
  type ExpensePivotRow,
  type ExpenseRow,
  type PnlRow,
  type PurchaseRegisterRow,
  type WarrantyExpiryRow,
} from '@/lib/showroom/reports';
import type { ReportColumn } from '@/lib/reportExport';
import type { PaymentMethod } from '@/types/showroom';
import { cn } from '@/lib/utils';

interface Props {
  range: DateRange;
  branch: string;
  period: string;
}

const ALL = '__all__';

// ------------------------------------------------------------------
// Purchase register
// ------------------------------------------------------------------

export function PurchaseRegisterReport({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [supplierId, setSupplierId] = useState(ALL);
  const [modelId, setModelId] = useState(ALL);
  const reg = useMemo(
    () =>
      purchaseRegister(data, derived, {
        range,
        branch,
        supplierId: supplierId === ALL ? undefined : supplierId,
        modelId: modelId === ALL ? undefined : modelId,
      }),
    [data, derived, range, branch, supplierId, modelId]
  );
  const suppliers = data.suppliers.filter((s) => !s.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
  const models = data.models.filter((m) => !m.isDeleted).sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`));

  const cols: ReportColumn<PurchaseRegisterRow>[] = [
    { header: 'Invoice', value: (r) => r.number },
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Supplier', value: (r) => r.supplier },
    { header: 'Supplier inv.', value: (r) => r.supplierInvoiceNo },
    { header: 'Item', value: (r) => r.item },
    { header: 'Type', value: (r) => r.kind },
    { header: 'Qty', value: (r) => r.qty, format: 'number' },
    { header: 'Unit cost', value: (r) => r.unitCost, format: 'money' },
    { header: 'Amount', value: (r) => r.amount, format: 'money' },
    { header: 'Extra costs', value: (r) => r.extra, format: 'money' },
    { header: 'Chassis numbers', value: (r) => r.chassisNos, render: (r) => <span className="font-mono text-xs">{r.chassisNos}</span> },
    { header: 'Status', value: (r) => r.status },
  ];
  return (
    <ReportTable
      title="Purchase register"
      subtitle={period}
      columns={cols}
      rows={reg.rows}
      rowKey={(r) => r.key}
      fileName="purchase-register"
      onRowClick={(r) => navigate(`/purchases/${r.invoiceId}`)}
      rowClassName={(r) => (r.status === 'Cancelled' ? 'text-muted-foreground line-through' : undefined)}
      showSummary
      summary={[
        ['Invoices', num(reg.invoices)],
        ['Scooters bought', num(reg.scooters)],
        ['Goods total', rs(reg.total)],
        ['Extra costs', rs(reg.extra)],
      ]}
      footer={['Total', '', '', '', '', '', reg.rows.filter((r) => r.status === 'Posted').reduce((t, r) => t + r.qty, 0), '', reg.total, reg.extra, '', '']}
      toolbar={
        <>
          <Select value={supplierId} onValueChange={setSupplierId}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All suppliers</SelectItem>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={modelId} onValueChange={setModelId}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All models</SelectItem>
              {models.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.brand} {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      }
    />
  );
}

// ------------------------------------------------------------------
// Expenses
// ------------------------------------------------------------------

export function ExpenseReportView({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const rep = useMemo(() => expenseReport(data, derived, { range, branch }), [data, derived, range, branch]);

  const pivotCols: ReportColumn<ExpensePivotRow>[] = [
    { header: 'Category', value: (r) => r.category },
    ...rep.months.map((m) => ({ header: fmtMonth(m), value: (r: ExpensePivotRow) => r.byMonth[m] || null, format: 'money' as const })),
    { header: 'Total', value: (r) => r.total, format: 'money' },
    { header: 'Of which on scooters', value: (r) => r.linked || null, format: 'money' },
  ];
  const listCols: ReportColumn<ExpenseRow>[] = [
    { header: 'No.', value: (r) => r.number },
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Category', value: (r) => r.category },
    { header: 'Amount', value: (r) => r.amount, format: 'money' },
    { header: 'Paid from', value: (r) => r.account },
    { header: 'Method', value: (r) => PAYMENT_METHOD_LABEL[r.method as PaymentMethod] || r.method },
    { header: 'Scooter', value: (r) => r.scooter, render: (r) => <span className="font-mono text-xs">{r.scooter}</span> },
    { header: 'Note', value: (r) => r.note },
    { header: 'Entered by', value: (r) => r.user },
  ];
  return (
    <div className="space-y-4">
      <ReportTable
        title="Expenses by category and month"
        description="Expenses linked to a scooter are part of that scooter's cost (shown in profit per scooter), not operating expenses."
        subtitle={period}
        columns={pivotCols}
        rows={rep.pivot}
        rowKey={(r) => r.category}
        fileName="expenses-by-category"
        showSummary
        summary={[
          ['Total expenses', rs(rep.total)],
          ['Operating', rs(rep.total - rep.linkedTotal)],
          ['On scooters', rs(rep.linkedTotal)],
          ['Entries', num(rep.rows.length)],
        ]}
        footer={['Total', ...rep.months.map((m) => rep.pivot.reduce((t, r) => t + (r.byMonth[m] || 0), 0)), rep.total, rep.linkedTotal]}
      />
      <ReportTable
        title="Expense list"
        subtitle={period}
        columns={listCols}
        rows={rep.rows}
        rowKey={(r) => r.id}
        fileName="expense-list"
        footer={['Total', '', '', rep.total, '', '', '', '', '']}
      />
    </div>
  );
}

// ------------------------------------------------------------------
// Cash book / day book
// ------------------------------------------------------------------

export function CashBookReport({ range, branch, period }: Props) {
  const { data, derived, accounts } = useShowroom();
  const [accountId, setAccountId] = useState<string>('all');
  const [view, setView] = useState<'entries' | 'days'>('entries');
  const cb = useMemo(() => cashBook(data, derived, { range, branch, accountId }), [data, derived, range, branch, accountId]);
  const accountName = accountId === 'all' ? 'All accounts' : accounts.find((a) => a.id === accountId)?.name || '';

  const toolbar = (
    <>
      <Select value={accountId} onValueChange={setAccountId}>
        <SelectTrigger className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All accounts</SelectItem>
          {accounts.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as 'entries' | 'days')} size="sm" variant="outline">
        <ToggleGroupItem value="entries">Every entry</ToggleGroupItem>
        <ToggleGroupItem value="days">Day totals</ToggleGroupItem>
      </ToggleGroup>
    </>
  );
  const summary: [string, string][] = [
    ['Opening balance', rs(cb.opening)],
    ['Money in', rs(cb.totalIn)],
    ['Money out', rs(cb.totalOut)],
    ['Closing balance', rs(cb.closing)],
  ];

  if (view === 'days') {
    const cols: ReportColumn<CashDayRow>[] = [
      { header: 'Day', value: (r) => r.day, format: 'date' },
      { header: 'Opening', value: (r) => r.opening, format: 'money' },
      { header: 'In', value: (r) => r.inAmt, format: 'money' },
      { header: 'Out', value: (r) => r.outAmt, format: 'money' },
      { header: 'Closing', value: (r) => r.closing, format: 'money' },
      { header: 'Entries', value: (r) => r.entries, format: 'number' },
    ];
    return (
      <ReportTable
        title={`Day book: ${accountName}`}
        subtitle={period}
        columns={cols}
        rows={cb.days}
        rowKey={(r) => r.day}
        fileName="day-book"
        toolbar={toolbar}
        showSummary
        summary={summary}
        footer={['Total', cb.opening, cb.totalIn, cb.totalOut, cb.closing, cb.rows.length]}
      />
    );
  }
  const cols: ReportColumn<CashBookRow>[] = [
    { header: 'Date', value: (r) => r.date, format: 'date' },
    { header: 'Ref', value: (r) => r.ref },
    ...(accountId === 'all' ? [{ header: 'Account', value: (r: CashBookRow) => r.account }] : []),
    { header: 'Description', value: (r) => r.description },
    { header: 'In', value: (r) => r.inAmt || null, format: 'money' },
    { header: 'Out', value: (r) => r.outAmt || null, format: 'money' },
    { header: 'Balance', value: (r) => r.balance, format: 'money' },
  ];
  return (
    <ReportTable
      title={`Cash book: ${accountName}`}
      description="Every rupee in and out, with the balance after each entry. Opening balance is everything before the period."
      subtitle={period}
      columns={cols}
      rows={cb.rows}
      rowKey={(r) => r.id}
      fileName="cash-book"
      toolbar={toolbar}
      showSummary
      summary={summary}
      footer={[...(accountId === 'all' ? ['Total', '', '', ''] : ['Total', '', '']), cb.totalIn, cb.totalOut, cb.closing]}
    />
  );
}

// ------------------------------------------------------------------
// Profit and loss
// ------------------------------------------------------------------

interface PnlLine {
  key: string;
  label: string;
  kind: 'head' | 'line' | 'sub' | 'total';
  get?: (r: PnlRow) => number;
}

export function PnlReport({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const pnl = useMemo(() => profitAndLoss(data, derived, { range, branch }), [data, derived, range, branch]);
  const lines: PnlLine[] = [
    { key: 'h-rev', label: 'Revenue', kind: 'head' },
    { key: 'scooterSales', label: 'Scooter sales (after discounts)', kind: 'line', get: (r) => r.scooterSales },
    { key: 'partsSales', label: 'Parts and accessories', kind: 'line', get: (r) => r.partsSales },
    { key: 'charges', label: 'Charges (registration, plate, other)', kind: 'line', get: (r) => r.charges },
    { key: 'markup', label: 'Installment markup', kind: 'line', get: (r) => r.markup },
    { key: 'returns', label: 'Less: sale returns', kind: 'line', get: (r) => r.returns },
    { key: 'revenue', label: 'Net revenue', kind: 'sub', get: (r) => r.revenue },
    { key: 'h-cogs', label: 'Cost of goods sold', kind: 'head' },
    { key: 'cogsScooters', label: 'Scooters (cost + freight + linked expenses)', kind: 'line', get: (r) => r.cogsScooters },
    { key: 'cogsParts', label: 'Parts and accessories', kind: 'line', get: (r) => r.cogsParts },
    { key: 'cogsFree', label: 'Free items given', kind: 'line', get: (r) => r.cogsFree },
    { key: 'cogsReturned', label: 'Less: returned goods back in stock', kind: 'line', get: (r) => r.cogsReturned },
    { key: 'cogs', label: 'Cost of goods sold', kind: 'sub', get: (r) => r.cogs },
    { key: 'gross', label: 'Gross profit', kind: 'total', get: (r) => r.gross },
    { key: 'h-oi', label: 'Other income', kind: 'head' },
    { key: 'lateFees', label: 'Late fees', kind: 'line', get: (r) => r.lateFees },
    { key: 'deductions', label: 'Deductions on returns', kind: 'line', get: (r) => r.deductions },
    { key: 'forfeits', label: 'Booking advances kept', kind: 'line', get: (r) => r.forfeits },
    { key: 'otherIncome', label: 'Other income', kind: 'sub', get: (r) => r.otherIncome },
    { key: 'h-exp', label: 'Operating expenses', kind: 'head' },
    ...pnl.categories.map((c) => ({ key: `exp:${c}`, label: c, kind: 'line' as const, get: (r: PnlRow) => r.expenses[c] || 0 })),
    { key: 'opex', label: 'Total expenses', kind: 'sub', get: (r) => r.opex },
    { key: 'net', label: 'Net profit', kind: 'total', get: (r) => r.net },
  ];

  const cols: ReportColumn<PnlLine>[] = [
    {
      header: 'Profit and loss',
      value: (l) => l.label,
      render: (l) => <span className={cn(l.kind === 'line' && 'pl-4', l.kind === 'head' && 'text-xs font-semibold uppercase tracking-wide text-muted-foreground')}>{l.label}</span>,
    },
    ...pnl.months.map((m) => ({
      header: fmtMonth(m.month),
      value: (l: PnlLine) => (l.get ? l.get(m) : null),
      format: 'money' as const,
    })),
    {
      header: 'Total',
      value: (l) => (l.get ? l.get(pnl.total) : null),
      format: 'money',
      render: (l) =>
        l.get ? <span className={cn(l.key === 'net' && (pnl.total.net < 0 ? 'text-destructive' : 'text-success'))}>{rs(l.get(pnl.total))}</span> : null,
    },
  ];
  const margin = pnl.total.revenue > 0 ? (pnl.total.net / pnl.total.revenue) * 100 : 0;
  return (
    <ReportTable
      title="Profit and loss"
      description="Sales minus cost of scooters sold minus expenses, per month. Sales count in the month the scooter was delivered; returns in the month they came back."
      subtitle={period}
      columns={cols}
      rows={pnl.months.length ? lines : []}
      rowKey={(l) => l.key}
      fileName="profit-and-loss"
      emptyText="No sales or expenses in this period"
      showSummary
      summary={[
        ['Net revenue', rs(pnl.total.revenue)],
        ['Gross profit', rs(pnl.total.gross)],
        ['Other income', rs(pnl.total.otherIncome)],
        ['Expenses', rs(pnl.total.opex)],
        ['Net profit', rs(pnl.total.net)],
        ['Net margin', `${num(margin, 1)}%`],
      ]}
      rowClassName={(l) => (l.kind === 'total' ? 'bg-muted/60 font-bold' : l.kind === 'sub' ? 'font-semibold' : l.kind === 'head' ? 'bg-muted/20' : undefined)}
      maxHeightClass="max-h-[720px]"
    />
  );
}

// ------------------------------------------------------------------
// Installment collection
// ------------------------------------------------------------------

export function CollectionReport({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const { rows, total } = useMemo(() => installmentCollection(data, derived, { range, branch }), [data, derived, range, branch]);
  const cols: ReportColumn<CollectionRow>[] = [
    { header: 'Month', value: (r) => fmtMonth(r.month) },
    { header: 'Installments due', value: (r) => r.dueCount, format: 'number' },
    { header: 'Amount due', value: (r) => r.due, format: 'money' },
    { header: 'Collected', value: (r) => r.collected, format: 'money' },
    { header: 'Receipts', value: (r) => r.receipts, format: 'number' },
    { header: 'Collection %', value: (r) => r.rate, format: 'percent' },
    { header: 'Late fees charged', value: (r) => r.lateFees, format: 'money' },
    {
      header: 'Still overdue',
      value: (r) => r.stillOverdue,
      format: 'money',
      render: (r) => <span className={cn(r.stillOverdue > 0 && 'font-semibold text-destructive')}>{rs(r.stillOverdue)}</span>,
    },
  ];
  return (
    <ReportTable
      title="Installment collection"
      description="Amount due is by due date; collected is by the day the money came in (it may pay older installments)."
      subtitle={period}
      columns={cols}
      rows={rows}
      rowKey={(r) => r.month}
      fileName="installment-collection"
      emptyText="No installments in this period"
      showSummary
      summary={[
        ['Due', rs(total.due)],
        ['Collected', rs(total.collected)],
        ['Collection rate', `${num(total.rate, 1)}%`],
        ['Late fees', rs(total.lateFees)],
        ['Still overdue', rs(total.stillOverdue)],
      ]}
      footer={['Total', total.dueCount, total.due, total.collected, total.receipts, total.rate, total.lateFees, total.stillOverdue]}
    />
  );
}

// ------------------------------------------------------------------
// Warranty expiry
// ------------------------------------------------------------------

export function WarrantyReport({ branch }: { branch: string }) {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [days, setDays] = useState('60');
  const rows = useMemo(() => warrantyExpiry(data, derived, { today: derived.today, withinDays: Number(days), branch }), [data, derived, days, branch]);
  const cols: ReportColumn<WarrantyExpiryRow>[] = [
    { header: 'Ends on', value: (r) => r.end, format: 'date' },
    { header: 'Days left', value: (r) => r.daysLeft, format: 'number' },
    { header: 'Part', value: (r) => r.part },
    { header: 'Customer', value: (r) => r.customer },
    { header: 'Phone', value: (r) => r.phone },
    { header: 'Model', value: (r) => r.model },
    { header: 'Chassis no.', value: (r) => r.chassisNo, render: (r) => <span className="font-mono text-xs">{r.chassisNo}</span> },
    { header: 'Sale', value: (r) => r.saleNumber },
    { header: 'Delivered', value: (r) => r.start, format: 'date' },
    { header: 'Km limit', value: (r) => (r.km ? `${num(r.km)} km` : '') },
  ];
  return (
    <ReportTable
      title="Warranty expiry"
      description="Sold scooters whose battery, motor or other part warranty ends soon: a good time to call the customer."
      subtitle={`Ending within ${days} days of ${fmtDate(derived.today)}`}
      columns={cols}
      rows={rows}
      rowKey={(r) => r.key}
      fileName="warranty-expiry"
      emptyText="No warranty ends in this window"
      onRowClick={(r) => navigate(`/stock/units/${r.unitId}`)}
      toolbar={
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="30">Next 30 days</SelectItem>
            <SelectItem value="60">Next 60 days</SelectItem>
            <SelectItem value="90">Next 90 days</SelectItem>
            <SelectItem value="180">Next 180 days</SelectItem>
          </SelectContent>
        </Select>
      }
    />
  );
}
