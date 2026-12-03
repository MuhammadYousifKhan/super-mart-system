import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ReportTable } from '@/components/reports/ReportTable';
import { EmptyState, SaleStatusBadge, UnitStatusBadge } from '@/components/showroom/common';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_METHOD_LABEL } from '@/lib/showroom/derive';
import { fmtDate, num, rs } from '@/lib/showroom/format';
import { partsStock, stockReport, unitHistory, type PartStockRow, type StockModelRow, type StockUnitRow } from '@/lib/showroom/reports';
import type { ReportColumn } from '@/lib/reportExport';
import { cn } from '@/lib/utils';
import { Search } from 'lucide-react';

export function StockReport({ branch }: { branch: string }) {
  const { data, derived, settings, branches } = useShowroom();
  const navigate = useNavigate();
  const [includeBooked, setIncludeBooked] = useState(true);
  const report = useMemo(
    () => stockReport(data, derived, { branch, agingDays: settings.agingDays, includeBooked, today: derived.today }),
    [data, derived, branch, settings.agingDays, includeBooked]
  );
  const parts = useMemo(() => partsStock(data, derived), [data, derived]);
  const multiBranch = branches.length > 1;

  const modelCols: ReportColumn<StockModelRow>[] = [
    { header: 'Model', value: (r) => r.model },
    { header: 'In stock', value: (r) => r.inStock, format: 'number' },
    { header: 'Booked', value: (r) => r.booked, format: 'number' },
    { header: 'Colours', value: (r) => r.colors },
    { header: `Over ${settings.agingDays} days`, value: (r) => r.aged, format: 'number' },
    { header: 'Oldest (days)', value: (r) => r.oldestDays, format: 'number' },
    { header: 'Cost value', value: (r) => r.cost, format: 'money' },
    { header: 'Sale value', value: (r) => r.saleValue, format: 'money' },
  ];
  const unitCols: ReportColumn<StockUnitRow>[] = [
    { header: 'Model', value: (r) => r.model },
    { header: 'Colour', value: (r) => r.color },
    { header: 'Chassis no.', value: (r) => r.chassisNo, render: (r) => <span className="font-mono text-xs">{r.chassisNo}</span> },
    { header: 'Motor no.', value: (r) => r.motorNo, render: (r) => <span className="font-mono text-xs">{r.motorNo}</span> },
    { header: 'Condition', value: (r) => r.condition },
    { header: 'Status', value: (r) => (r.status === 'booked' ? 'Booked' : 'In stock'), render: (r) => <UnitStatusBadge status={r.status} /> },
    ...(multiBranch ? [{ header: 'Branch', value: (r: StockUnitRow) => r.branch }] : []),
    { header: 'Supplier', value: (r) => r.supplier },
    { header: 'Stock-in date', value: (r) => r.stockInDate, format: 'date' },
    {
      header: 'Days in stock',
      value: (r) => r.days,
      format: 'number',
      render: (r) => <span className={cn('tabular-nums', r.aged && 'font-semibold text-warning')}>{r.days}{r.aged ? ' (aged)' : ''}</span>,
    },
    { header: 'Cost', value: (r) => r.cost, format: 'money' },
    { header: 'Sale price', value: (r) => r.salePrice, format: 'money' },
  ];
  const partCols: ReportColumn<PartStockRow>[] = [
    { header: 'Part', value: (r) => r.name },
    { header: 'SKU', value: (r) => r.sku },
    { header: 'Category', value: (r) => r.category },
    { header: 'Qty', value: (r) => r.qty, format: 'number' },
    { header: 'Min qty', value: (r) => r.minQty, format: 'number' },
    { header: 'Stock level', value: (r) => (r.low ? 'Low' : 'OK'), render: (r) => (r.low ? <Badge variant="outline" className="border-warning/40 text-warning">Low: reorder</Badge> : <span className="text-muted-foreground">OK</span>) },
    { header: 'Cost value', value: (r) => r.costValue, format: 'money' },
    { header: 'Sale value', value: (r) => r.saleValue, format: 'money' },
  ];

  const t = report.totals;
  return (
    <div className="space-y-4">
      <ReportTable
        title="Scooters in stock by model"
        subtitle={`As of ${fmtDate(derived.today)}`}
        columns={modelCols}
        rows={report.byModel}
        rowKey={(r) => r.modelId}
        fileName="stock-by-model"
        emptyText="No scooters in stock"
        showSummary
        summary={[
          ['In stock', num(t.inStock)],
          ['Booked (held)', num(t.booked)],
          [`Over ${settings.agingDays} days`, num(t.aged)],
          ['Cost value', rs(t.cost)],
          ['Sale value', rs(t.saleValue)],
        ]}
        footer={['Total', report.byModel.reduce((s, r) => s + r.inStock, 0), report.byModel.reduce((s, r) => s + r.booked, 0), '', t.aged, '', t.cost, t.saleValue]}
        toolbar={
          <div className="flex items-center gap-2">
            <Switch id="incl-booked" checked={includeBooked} onCheckedChange={setIncludeBooked} />
            <Label htmlFor="incl-booked" className="text-sm">Include booked</Label>
          </div>
        }
      />
      <ReportTable
        title="Scooter list"
        description="Every scooter in the showroom with its numbers and days in stock. Click a row for its history."
        subtitle={`As of ${fmtDate(derived.today)}`}
        columns={unitCols}
        rows={report.rows}
        rowKey={(r) => r.unitId}
        fileName="stock-scooters"
        emptyText="No scooters in stock"
        onRowClick={(r) => navigate(`/stock/units/${r.unitId}`)}
        rowClassName={(r) => (r.aged ? 'bg-warning/5' : undefined)}
      />
      <ReportTable
        title="Parts and accessories"
        subtitle={`As of ${fmtDate(derived.today)}`}
        columns={partCols}
        rows={parts}
        rowKey={(r) => r.partId}
        fileName="stock-parts"
        emptyText="No parts added yet"
        showSummary
        summary={[
          ['Items', num(parts.length)],
          ['Low stock', num(parts.filter((p) => p.low).length)],
          ['Cost value', rs(parts.reduce((s, p) => s + p.costValue, 0))],
          ['Sale value', rs(parts.reduce((s, p) => s + p.saleValue, 0))],
        ]}
        rowClassName={(r) => (r.low ? 'bg-warning/5' : undefined)}
      />
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  down_payment: 'Down payment',
  booking_token: 'Booking advance',
  sale_payment: 'Payment',
  installment: 'Installment',
  customer_payment: 'Payment',
  refund: 'Refund',
  trade_in: 'Trade-in',
  credit_applied: 'Credit used',
  supplier_payment: 'Supplier payment',
  supplier_refund: 'Supplier refund',
};

/** Search one motor or chassis number: who supplied it, cost, who bought it, payments, warranty. */
export function UnitHistoryReport() {
  const { data, derived } = useShowroom();
  const { can } = useAuth();
  const [unitId, setUnitId] = useState<string>('');
  const h = useMemo(() => (unitId ? unitHistory(data, derived, unitId, derived.today) : undefined), [data, derived, unitId]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <UnitScanInput
            statuses={['in_stock', 'booked', 'sold_due', 'sold_paid', 'returned']}
            onSelect={(u) => setUnitId(u.id)}
            placeholder="Scan or type a chassis or motor number"
            autoFocus
          />
        </CardContent>
      </Card>
      {!h ? (
        <EmptyState icon={<Search className="h-8 w-8" />} title="Find a scooter" text="Type or scan its chassis or motor number to see its full history." />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-lg">
                  {h.model ? `${h.model.brand} ${h.model.name}` : 'Scooter'} · {h.unit.color}
                </CardTitle>
                <p className="mt-1 font-mono text-sm text-muted-foreground">
                  CH {h.unit.chassisNo} · MT {h.unit.motorNo}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <UnitStatusBadge status={h.status} />
                <Button asChild variant="outline" size="sm">
                  <Link to={`/stock/units/${h.unit.id}`}>
                    Open scooter <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <Info title="Numbers">
                <Row k="Battery serial(s)" v={h.unit.batterySerials.join(', ') || '-'} mono />
                <Row k="Controller serial" v={h.unit.controllerSerial || '-'} mono />
                <Row k="Charger serial" v={h.unit.chargerSerial || '-'} mono />
                <Row k="Key no." v={h.unit.keyNo || '-'} />
                <Row k="Year" v={String(h.unit.year || '-')} />
                <Row k="Condition" v={h.unit.condition === 'used' ? 'Used' : 'New'} />
              </Info>
              <Info title="Came in">
                <Row k="Supplier" v={h.supplierName || (h.tradeInFrom ? 'Trade-in' : '-')} />
                <Row
                  k="Purchase invoice"
                  v={
                    h.invoice ? (
                      can.purchase ? (
                        <Link className="text-primary hover:underline" to={`/purchases/${h.invoice.id}`}>
                          {h.invoice.number}
                        </Link>
                      ) : (
                        h.invoice.number
                      )
                    ) : (
                      '-'
                    )
                  }
                />
                <Row k="Stock-in date" v={fmtDate(h.unit.stockInDate)} />
                {h.tradeInFrom && <Row k="Traded in by" v={`${h.tradeInFrom.customer || '-'} (${h.tradeInFrom.saleNumber || ''})`} />}
                {h.returnNumber && <Row k="Returned to supplier" v={h.returnNumber} />}
              </Info>
              <Info title="Cost">
                <Row k="Purchase cost" v={rs(h.cost.purchase)} />
                <Row k="Extra cost share" v={rs(h.cost.extra)} />
                <Row k="Linked expenses" v={rs(h.cost.linked)} />
                <Row k="Total cost" v={<b>{rs(h.cost.total)}</b>} />
                <Row k="Sale price" v={rs(h.unit.salePrice)} />
              </Info>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sales and bookings</CardTitle>
            </CardHeader>
            <CardContent>
              {h.sales.length === 0 ? (
                <p className="text-sm text-muted-foreground">Not sold or booked yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sale</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {h.sales.map((s) => (
                      <TableRow key={s.sale.id}>
                        <TableCell>
                          <Link className="text-primary hover:underline" to={`/sales/${s.sale.id}`}>
                            {s.sale.number}
                          </Link>
                        </TableCell>
                        <TableCell>{fmtDate(s.sale.deliveredAt || s.sale.date)}</TableCell>
                        <TableCell>{s.customer}</TableCell>
                        <TableCell>{s.phone}</TableCell>
                        <TableCell className="text-right tabular-nums">{rs(s.sale.total)}</TableCell>
                        <TableCell className="text-right tabular-nums">{rs(s.balance)}</TableCell>
                        <TableCell>
                          <SaleStatusBadge status={derived.saleFin.get(s.sale.id)?.status || s.sale.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payments on the current sale</CardTitle>
              </CardHeader>
              <CardContent>
                {h.payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No payments.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Receipt</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {h.payments.map((p) => {
                        const reversed = derived.reversedIds.has(p.id);
                        return (
                          <TableRow key={p.id} className={cn((reversed || p.reversalOfId) && 'text-muted-foreground')}>
                            <TableCell className="font-mono text-xs">{p.receiptNo}</TableCell>
                            <TableCell>{fmtDate(p.date)}</TableCell>
                            <TableCell>
                              {p.reversalOfId ? 'Reversal' : KIND_LABEL[p.kind] || p.kind}
                              {reversed && <span className="ml-1 text-xs text-destructive">(reversed)</span>}
                            </TableCell>
                            <TableCell>{p.splits.map((s) => PAYMENT_METHOD_LABEL[s.method]).join(' + ') || '-'}</TableCell>
                            <TableCell className={cn('text-right tabular-nums', reversed && 'line-through')}>
                              {p.direction === 'out' || p.reversalOfId ? '-' : ''}
                              {rs(p.amount)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Warranty</CardTitle>
              </CardHeader>
              <CardContent>
                {h.warranty.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No warranty terms on this model.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Part</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead>Km limit</TableHead>
                        <TableHead>Valid until</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {h.warranty.map((w) => (
                        <TableRow key={w.part}>
                          <TableCell className="font-medium">{w.part}</TableCell>
                          <TableCell>
                            {w.months}
                            {w.extraMonths ? ` + ${w.extraMonths}` : ''} months
                          </TableCell>
                          <TableCell>{w.km ? `${num(w.km)} km` : '-'}</TableCell>
                          <TableCell>
                            {w.end ? (
                              <span className={cn(w.daysLeft !== undefined && w.daysLeft < 0 && 'text-muted-foreground line-through')}>
                                {fmtDate(w.end)}
                                {w.daysLeft !== undefined && w.daysLeft >= 0 ? ` (${w.daysLeft} days left)` : ' (expired)'}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Starts on delivery</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          {h.linkedExpenses.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Expenses linked to this scooter</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {h.linkedExpenses.map((e) => (
                  <div key={e.id} className="flex justify-between gap-2">
                    <span>
                      {fmtDate(e.date)} · {e.category}
                      {e.note ? ` · ${e.note}` : ''}
                    </span>
                    <span className="tabular-nums">{rs(e.amount)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <div className="space-y-1 text-sm">{children}</div>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn('text-right', mono && 'font-mono text-xs')}>{v}</span>
    </div>
  );
}
