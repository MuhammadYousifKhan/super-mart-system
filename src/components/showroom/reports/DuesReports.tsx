import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ReportTable } from '@/components/reports/ReportTable';
import { CustomerPicker } from '@/components/showroom/CustomerPicker';
import { EmptyState } from '@/components/showroom/common';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { fmtDate, num, rs } from '@/lib/showroom/format';
import {
  customerDues,
  payables,
  recoveryList,
  statement,
  type CustomerDueRow,
  type DateRange,
  type PayableItem,
  type RecoveryRow,
  type StatementRow,
  type SupplierDueRow,
} from '@/lib/showroom/reports';
import type { ReportColumn } from '@/lib/reportExport';
import { cn } from '@/lib/utils';
import { BookOpen } from 'lucide-react';

/** Who owes what, oldest first, and this week's recovery list. */
export function ReceivablesReport({ branch }: { branch: string }) {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [view, setView] = useState<'dues' | 'recovery'>('dues');
  const [days, setDays] = useState('7');
  const dues = useMemo(() => customerDues(data, derived, { branch, today: derived.today }), [data, derived, branch]);
  const recovery = useMemo(
    () => recoveryList(data, derived, { branch, today: derived.today, days: Number(days) }),
    [data, derived, branch, days]
  );

  const total = dues.reduce((t, r) => t + r.balance, 0);
  const bucket = (min: number, max = Infinity) => dues.filter((r) => r.ageDays >= min && r.ageDays < max).reduce((t, r) => t + r.balance, 0);

  const toggle = (
    <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as 'dues' | 'recovery')} size="sm" variant="outline">
      <ToggleGroupItem value="dues">Who owes</ToggleGroupItem>
      <ToggleGroupItem value="recovery">Recovery list</ToggleGroupItem>
    </ToggleGroup>
  );

  if (view === 'recovery') {
    const cols: ReportColumn<RecoveryRow>[] = [
      { header: 'Due date', value: (r) => r.dueDate, format: 'date' },
      { header: 'Customer', value: (r) => r.customer },
      { header: 'Phone', value: (r) => r.phone },
      { header: 'Sale', value: (r) => r.saleNumber },
      { header: 'What', value: (r) => (r.what === 'installment' ? `Installment ${r.seq}` : 'Promised payment') },
      { header: 'Amount', value: (r) => r.amount, format: 'money' },
      {
        header: 'Days late',
        value: (r) => r.daysLate,
        format: 'number',
        render: (r) => <span className={cn('tabular-nums', r.daysLate > 0 && 'font-semibold text-destructive')}>{r.daysLate || '-'}</span>,
      },
      { header: 'Guarantor', value: (r) => [r.guarantor, r.guarantorPhone].filter(Boolean).join(' · ') },
    ];
    return (
      <ReportTable
        title="Recovery list"
        description="Installments and promised payments to collect, overdue first. Print it for the recovery round."
        subtitle={`Due up to ${days} days from ${fmtDate(derived.today)}`}
        columns={cols}
        rows={recovery}
        rowKey={(r) => r.key}
        fileName="recovery-list"
        emptyText="Nothing to collect"
        onRowClick={(r) => navigate(`/sales/${r.saleId}`)}
        rowClassName={(r) => (r.daysLate > 0 ? 'bg-destructive/5' : undefined)}
        showSummary
        summary={[
          ['To collect', rs(recovery.reduce((t, r) => t + r.amount, 0))],
          ['Overdue', rs(recovery.filter((r) => r.daysLate > 0).reduce((t, r) => t + r.amount, 0))],
          ['Customers', num(new Set(recovery.map((r) => r.customerId)).size)],
        ]}
        footer={['Total', '', '', '', '', recovery.reduce((t, r) => t + r.amount, 0), '', '']}
        toolbar={
          <>
            {toggle}
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Due today</SelectItem>
                <SelectItem value="7">Next 7 days</SelectItem>
                <SelectItem value="15">Next 15 days</SelectItem>
                <SelectItem value="30">Next 30 days</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
      />
    );
  }

  const cols: ReportColumn<CustomerDueRow>[] = [
    { header: 'Customer', value: (r) => r.name },
    { header: 'Phone', value: (r) => r.phone },
    { header: 'CNIC', value: (r) => r.cnic },
    { header: 'Balance due', value: (r) => r.balance, format: 'money' },
    { header: 'Owed since', value: (r) => r.oldestDay, format: 'date' },
    {
      header: 'Age (days)',
      value: (r) => r.ageDays,
      format: 'number',
      render: (r) => <span className={cn('tabular-nums', r.ageDays > 90 ? 'font-semibold text-destructive' : r.ageDays > 30 && 'text-warning')}>{r.ageDays}</span>,
    },
    { header: 'Open sales', value: (r) => r.openSales, format: 'number' },
    { header: 'Overdue inst.', value: (r) => r.overdueCount, format: 'number' },
    { header: 'Overdue amount', value: (r) => r.overdueAmount, format: 'money' },
    { header: 'Next due', value: (r) => r.nextDueDate, format: 'date' },
    { header: 'Promised', value: (r) => r.promisedDate, format: 'date' },
  ];
  return (
    <ReportTable
      title="Customer dues (receivables)"
      description="Who owes what, oldest first. Click a customer to open their ledger and take a payment."
      subtitle={`As of ${fmtDate(derived.today)}`}
      columns={cols}
      rows={dues}
      rowKey={(r) => r.customerId}
      fileName="customer-dues"
      emptyText="No customer owes anything"
      onRowClick={(r) => navigate(`/customers/${r.customerId}`)}
      rowClassName={(r) => (r.overdueCount > 0 ? 'bg-destructive/5' : undefined)}
      toolbar={toggle}
      showSummary
      summary={[
        ['Customers', num(dues.length)],
        ['Total due', rs(total)],
        ['Overdue installments', rs(dues.reduce((t, r) => t + r.overdueAmount, 0))],
        ['0-30 days', rs(bucket(0, 31))],
        ['31-90 days', rs(bucket(31, 91))],
        ['Over 90 days', rs(bucket(91))],
      ]}
      footer={['Total', '', '', total, '', '', dues.reduce((t, r) => t + r.openSales, 0), dues.reduce((t, r) => t + r.overdueCount, 0), dues.reduce((t, r) => t + r.overdueAmount, 0), '', '']}
    />
  );
}

/** What we owe each supplier, with the open invoices oldest first. */
export function PayablesReport() {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const { rows, items } = useMemo(() => payables(data, derived, { today: derived.today }), [data, derived]);
  const owed = rows.filter((r) => r.balance > 0).reduce((t, r) => t + r.balance, 0);
  const advance = rows.filter((r) => r.balance < 0).reduce((t, r) => t - r.balance, 0);

  const cols: ReportColumn<SupplierDueRow>[] = [
    { header: 'Supplier', value: (r) => r.name },
    { header: 'Phone', value: (r) => r.phone },
    {
      header: 'We owe',
      value: (r) => r.balance,
      format: 'money',
      render: (r) => (r.balance < 0 ? <span className="text-success">{rs(-r.balance)} advance</span> : rs(r.balance)),
    },
    { header: 'Oldest unpaid', value: (r) => r.oldestRef },
    { header: 'Since', value: (r) => r.oldestDay, format: 'date' },
    { header: 'Age (days)', value: (r) => r.ageDays, format: 'number' },
    { header: 'Unpaid items', value: (r) => r.unpaidItems, format: 'number' },
    { header: 'Total billed', value: (r) => r.billed, format: 'money' },
  ];
  const itemCols: ReportColumn<PayableItem>[] = [
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Supplier', value: (r) => r.supplier },
    { header: 'Ref', value: (r) => r.ref },
    { header: 'Description', value: (r) => r.description },
    { header: 'Amount', value: (r) => r.amount, format: 'money' },
    { header: 'Paid / returned', value: (r) => r.settled, format: 'money' },
    { header: 'Still owed', value: (r) => r.remaining, format: 'money' },
    { header: 'Age (days)', value: (r) => r.ageDays, format: 'number' },
  ];
  return (
    <div className="space-y-4">
      <ReportTable
        title="Supplier dues (payables)"
        description="Payments and returns settle the oldest invoices first."
        subtitle={`As of ${fmtDate(derived.today)}`}
        columns={cols}
        rows={rows}
        rowKey={(r) => r.supplierId}
        fileName="supplier-dues"
        emptyText="Nothing owed to suppliers"
        onRowClick={(r) => navigate(`/suppliers/${r.supplierId}`)}
        showSummary
        summary={[
          ['We owe', rs(owed)],
          ['Suppliers', num(rows.filter((r) => r.balance > 0).length)],
          ...(advance > 0 ? ([['Advances with suppliers', rs(advance)]] as [string, string][]) : []),
        ]}
        footer={['Total', '', owed, '', '', '', rows.reduce((t, r) => t + r.unpaidItems, 0), rows.reduce((t, r) => t + r.billed, 0)]}
      />
      <ReportTable
        title="Open invoices, oldest first"
        columns={itemCols}
        rows={items}
        rowKey={(r) => `${r.supplierId}:${r.ref}:${r.day}:${r.amount}`}
        fileName="open-supplier-invoices"
        emptyText="No open invoices"
        footer={['Total', '', '', '', items.reduce((t, r) => t + r.amount, 0), items.reduce((t, r) => t + r.settled, 0), items.reduce((t, r) => t + r.remaining, 0), '']}
      />
    </div>
  );
}

/** Customer or supplier statement with a running balance. */
export function LedgerReport({ range, period }: { range: DateRange; period: string }) {
  const { data, derived } = useShowroom();
  const { can } = useAuth();
  const [book, setBook] = useState<'customer' | 'supplier'>('customer');
  const [customerId, setCustomerId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const ownerId = book === 'customer' ? customerId : supplierId;
  const st = useMemo(() => (ownerId ? statement(derived, book, ownerId, range) : undefined), [derived, book, ownerId, range]);
  const party = book === 'customer' ? derived.customerById.get(customerId) : derived.supplierById.get(supplierId);
  const suppliers = data.suppliers.filter((s) => !s.isDeleted).sort((a, b) => a.name.localeCompare(b.name));

  const isCust = book === 'customer';
  const cols: ReportColumn<StatementRow>[] = [
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Ref', value: (r) => r.ref },
    { header: 'Description', value: (r) => r.description },
    { header: isCust ? 'Charged' : 'Paid / returned', value: (r) => r.debit || null, format: 'money' },
    { header: isCust ? 'Paid / credited' : 'Billed', value: (r) => r.credit || null, format: 'money' },
    {
      header: 'Balance',
      value: (r) => r.balance,
      format: 'money',
      render: (r) => <span className={cn('font-medium', r.balance < 0 && 'text-success')}>{r.balance < 0 ? `${rs(-r.balance)} cr` : rs(r.balance)}</span>,
    },
  ];

  const picker = (
    <div className="flex flex-wrap items-center gap-2">
      {can.purchase && (
        <ToggleGroup type="single" value={book} onValueChange={(v) => v && setBook(v as 'customer' | 'supplier')} size="sm" variant="outline">
          <ToggleGroupItem value="customer">Customer</ToggleGroupItem>
          <ToggleGroupItem value="supplier">Supplier</ToggleGroupItem>
        </ToggleGroup>
      )}
      {isCust ? (
        <div className="w-72">
          <CustomerPicker value={customerId} onChange={setCustomerId} />
        </div>
      ) : (
        <Select value={supplierId} onValueChange={setSupplierId}>
          <SelectTrigger className="w-72">
            <SelectValue placeholder="Choose a supplier" />
          </SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );

  if (!st || !party) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border bg-card p-4">{picker}</div>
        <EmptyState icon={<BookOpen className="h-8 w-8" />} title={`Choose a ${book}`} text="The statement shows every entry with a running balance, ready to print." />
      </div>
    );
  }

  const fmtBal = (n: number) => (n < 0 ? `${rs(-n)} ${isCust ? 'credit' : 'advance'}` : rs(n));
  return (
    <ReportTable
      title={`Statement: ${party.name}`}
      description={isCust ? 'Positive balance = the customer owes the showroom.' : 'Positive balance = the showroom owes the supplier.'}
      subtitle={`${party.name}${party.phone ? ` · ${party.phone}` : ''} · ${period}`}
      columns={cols}
      rows={st.rows}
      rowKey={(r) => r.id}
      fileName={`statement-${party.name.replace(/\s+/g, '-').toLowerCase()}`}
      emptyText="No entries in this period"
      toolbar={picker}
      showSummary
      summary={[
        ['Opening balance', fmtBal(st.opening)],
        [isCust ? 'Charged' : 'Paid / returned', rs(st.debit)],
        [isCust ? 'Paid / credited' : 'Billed', rs(st.credit)],
        ['Closing balance', fmtBal(st.closing)],
      ]}
      footer={['', '', 'Closing balance', st.debit, st.credit, st.closing]}
    />
  );
}
