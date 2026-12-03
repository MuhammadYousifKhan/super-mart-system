import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ReportTable } from '@/components/reports/ReportTable';
import { SaleStatusBadge } from '@/components/showroom/common';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_MODE_LABEL } from '@/lib/showroom/derive';
import { num, rs } from '@/lib/showroom/format';
import {
  partsMargin,
  profitPerScooter,
  salesList,
  salesRegister,
  type DateRange,
  type SaleListRow,
  type SalesGroupBy,
  type SalesGroupRow,
  type ScooterProfitRow,
} from '@/lib/showroom/reports';
import type { ReportColumn } from '@/lib/reportExport';
import type { PaymentMode, SaleStatus } from '@/types/showroom';
import { cn } from '@/lib/utils';

interface Props {
  range: DateRange;
  branch: string;
  period: string;
}

type View = SalesGroupBy | 'list';

/** Sales by day, model or salesperson, or every sale. */
export function SalesRegisterReport({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [view, setView] = useState<View>('day');
  const list = useMemo(() => salesList(data, derived, { range, branch }), [data, derived, range, branch]);
  const grouped = useMemo(
    () => (view === 'list' ? [] : salesRegister(data, derived, { range, branch, groupBy: view })),
    [data, derived, range, branch, view]
  );

  const live = list.filter((r) => !r.returned);
  const summary: [string, string][] = [
    ['Sales', num(live.length)],
    ['Scooters sold', num(live.filter((r) => r.model).length)],
    ['Sales value', rs(live.reduce((t, r) => t + r.total, 0))],
    ['Discount given', rs(live.reduce((t, r) => t + r.discount, 0))],
    ['Paid so far', rs(live.reduce((t, r) => t + r.paid, 0))],
    ['Still due', rs(live.reduce((t, r) => t + r.balance, 0))],
  ];
  if (list.length !== live.length) summary.push(['Returned', num(list.length - live.length)]);

  const toggle = (
    <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as View)} size="sm" variant="outline">
      <ToggleGroupItem value="day">By day</ToggleGroupItem>
      <ToggleGroupItem value="model">By model</ToggleGroupItem>
      <ToggleGroupItem value="salesperson">By salesperson</ToggleGroupItem>
      <ToggleGroupItem value="list">Every sale</ToggleGroupItem>
    </ToggleGroup>
  );

  if (view === 'list') {
    const cols: ReportColumn<SaleListRow>[] = [
      { header: 'Sale', value: (r) => r.number },
      { header: 'Date', value: (r) => r.day, format: 'date' },
      { header: 'Customer', value: (r) => r.customer },
      { header: 'Salesperson', value: (r) => r.salesperson },
      { header: 'Scooter', value: (r) => r.model || r.items },
      { header: 'Chassis no.', value: (r) => r.chassisNo, render: (r) => <span className="font-mono text-xs">{r.chassisNo}</span> },
      { header: 'Payment', value: (r) => PAYMENT_MODE_LABEL[r.mode as PaymentMode] || r.mode },
      { header: 'Total', value: (r) => r.total, format: 'money' },
      { header: 'Discount', value: (r) => r.discount, format: 'money' },
      { header: 'Paid', value: (r) => r.paid, format: 'money' },
      { header: 'Balance', value: (r) => r.balance, format: 'money' },
      { header: 'Status', value: (r) => r.status, render: (r) => <SaleStatusBadge status={r.status as SaleStatus} /> },
    ];
    return (
      <ReportTable
        title="Sales register"
        subtitle={period}
        columns={cols}
        rows={list}
        rowKey={(r) => r.saleId}
        fileName="sales-register"
        toolbar={toggle}
        showSummary
        summary={summary}
        onRowClick={(r) => navigate(`/sales/${r.saleId}`)}
        rowClassName={(r) => (r.returned ? 'text-muted-foreground line-through' : undefined)}
        footer={['Total', '', '', '', '', '', '', live.reduce((t, r) => t + r.total, 0), live.reduce((t, r) => t + r.discount, 0), live.reduce((t, r) => t + r.paid, 0), live.reduce((t, r) => t + r.balance, 0), '']}
      />
    );
  }

  const label = view === 'day' ? 'Day' : view === 'model' ? 'Model' : 'Salesperson';
  const cols: ReportColumn<SalesGroupRow>[] = [
    { header: label, value: (r) => r.label, format: view === 'day' ? 'date' : 'text' },
    { header: 'Sales', value: (r) => r.count, format: 'number' },
    { header: 'Scooters', value: (r) => r.scooters, format: 'number' },
    { header: 'Value', value: (r) => r.value, format: 'money' },
    { header: 'Discount', value: (r) => r.discount, format: 'money' },
    { header: 'Paid', value: (r) => r.paid, format: 'money' },
    { header: 'Balance', value: (r) => r.balance, format: 'money' },
    { header: 'Returned', value: (r) => r.returned, format: 'number' },
  ];
  const s = (k: keyof SalesGroupRow) => grouped.reduce((t, r) => t + (r[k] as number), 0);
  return (
    <ReportTable
      title={`Sales by ${label.toLowerCase()}`}
      subtitle={period}
      columns={cols}
      rows={grouped}
      rowKey={(r) => r.key}
      fileName={`sales-by-${view}`}
      toolbar={toggle}
      showSummary
      summary={summary}
      footer={['Total', s('count'), s('scooters'), s('value'), s('discount'), s('paid'), s('balance'), s('returned')]}
    />
  );
}

/** Sale price minus cost and linked expenses, per scooter (Admin only). */
export function ProfitPerScooterReport({ range, branch, period }: Props) {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const rows = useMemo(() => profitPerScooter(data, derived, { range, branch }), [data, derived, range, branch]);
  const parts = useMemo(() => partsMargin(data, derived, { range, branch }), [data, derived, range, branch]);
  const sum = (k: keyof ScooterProfitRow) => rows.reduce((t, r) => t + (r[k] as number), 0);
  const revenue = sum('net') + sum('markup');
  const profit = sum('profit');

  const cols: ReportColumn<ScooterProfitRow>[] = [
    { header: 'Sale', value: (r) => r.number },
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Model', value: (r) => r.model },
    { header: 'Chassis no.', value: (r) => r.chassisNo, render: (r) => <span className="font-mono text-xs">{r.chassisNo}</span> },
    { header: 'Condition', value: (r) => r.condition },
    { header: 'Customer', value: (r) => r.customer },
    { header: 'Price', value: (r) => r.price, format: 'money' },
    { header: 'Discount', value: (r) => r.discount, format: 'money' },
    { header: 'Net price', value: (r) => r.net, format: 'money' },
    { header: 'Markup', value: (r) => r.markup, format: 'money' },
    { header: 'Purchase cost', value: (r) => r.purchase, format: 'money' },
    { header: 'Extra cost', value: (r) => r.extra, format: 'money' },
    { header: 'Linked expenses', value: (r) => r.linked, format: 'money' },
    { header: 'Free items', value: (r) => r.freeItems, format: 'money' },
    {
      header: 'Profit',
      value: (r) => r.profit,
      format: 'money',
      render: (r) => <span className={cn('font-semibold', r.profit < 0 && 'text-destructive')}>{rs(r.profit)}</span>,
    },
    { header: 'Margin', value: (r) => r.margin, format: 'percent' },
  ];

  return (
    <ReportTable
      title="Profit per scooter"
      description="Net price (after discounts) plus installment markup, minus purchase cost, share of freight/extra costs, expenses linked to the scooter and free items given with it. Returned sales are left out."
      subtitle={period}
      columns={cols}
      rows={rows}
      rowKey={(r) => `${r.saleId}:${r.chassisNo}`}
      fileName="profit-per-scooter"
      onRowClick={(r) => navigate(`/sales/${r.saleId}`)}
      showSummary
      summary={[
        ['Scooters sold', num(rows.length)],
        ['Scooter revenue', rs(revenue)],
        ['Scooter profit', rs(profit)],
        ['Average margin', revenue > 0 ? `${num((profit / revenue) * 100, 1)}%` : '-'],
        ['Parts margin', rs(parts.margin)],
        ['Charges collected', rs(parts.charges)],
      ]}
      footer={[
        'Total',
        '',
        '',
        '',
        '',
        '',
        sum('price'),
        sum('discount'),
        sum('net'),
        sum('markup'),
        sum('purchase'),
        sum('extra'),
        sum('linked'),
        sum('freeItems'),
        profit,
        revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0,
      ]}
      emptyText={`No scooters sold ${period === 'All time' ? 'yet' : 'in this period'}`}
    />
  );
}

