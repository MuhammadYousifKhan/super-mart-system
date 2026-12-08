import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bike, Pencil, QrCode, ShieldCheck, ShoppingCart } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { ClaimStatusBadge, EmptyState, Page, PageHeader, SaleStatusBadge, UnitStatusBadge } from '@/components/showroom/common';
import { ReceiptPrintButton } from '@/components/showroom/printing';
import { QrStickerDialog } from '@/components/showroom/stock/QrStickerDialog';
import { UnitEditDialog } from '@/components/showroom/stock/UnitEditDialog';
import { daysInStock } from '@/components/showroom/stock/stockUtils';
import { PAYMENT_MODE_LABEL, unitStatusOf } from '@/lib/showroom/derive';
import { addPeriods } from '@/lib/showroom/installments';
import { cmpText, dayOf, fmtDate, fmtDateTime, num, rs } from '@/lib/showroom/format';
import { RecordActivity } from '@/components/showroom/RecordActivity';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  if (children === undefined || children === null || children === '') return null;
  return (
    <div className="flex justify-between gap-4 border-b border-border/50 py-1.5 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('text-right font-medium', mono && 'font-mono')}>{children}</span>
    </div>
  );
}

export default function UnitDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, derived } = useShowroom();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [stickers, setStickers] = useState(false);

  const unit = derived.unitById.get(id) || data.units.find((u) => u.id === id);
  const sales = useMemo(() => (derived.salesByUnit.get(id) || []).slice().sort((a, b) => cmpText(a.date, b.date)), [derived, id]);

  if (!unit) {
    return (
      <Page>
        <EmptyState icon={<Bike className="h-10 w-10" />} title="Scooter not found" action={<Button onClick={() => navigate('/stock')}>Back to stock</Button>} />
      </Page>
    );
  }

  const model = derived.modelById.get(unit.modelId) || data.models.find((m) => m.id === unit.modelId);
  const status = unitStatusOf(unit, derived);
  const cost = derived.unitCost.get(unit.id) || { purchase: unit.purchaseCost, extra: unit.extraCost, linked: 0, total: unit.purchaseCost + unit.extraCost };
  const linkedExpenses = data.expenses.filter((e) => !e.isDeleted && e.unitId === unit.id);
  const invoice = unit.purchaseInvoiceId ? derived.purchaseById.get(unit.purchaseInvoiceId) || data.purchase_invoices.find((p) => p.id === unit.purchaseInvoiceId) : undefined;
  const supplier = unit.supplierId ? derived.supplierById.get(unit.supplierId) : undefined;
  const tradeIn = unit.tradeInId ? data.trade_ins.find((t) => t.id === unit.tradeInId) : undefined;
  const tradeInSale = tradeIn ? derived.saleById.get(tradeIn.saleId) : undefined;
  const tradeInCustomer = tradeIn ? derived.customerById.get(tradeIn.customerId) : undefined;
  const purchaseReturn = data.purchase_returns.find((r) => !r.isDeleted && r.unitIds.includes(unit.id));
  const currentSale = unit.saleId ? derived.saleById.get(unit.saleId) : undefined;
  const fin = currentSale ? derived.saleFin.get(currentSale.id) : undefined;
  const customer = currentSale ? derived.customerById.get(currentSale.customerId) : undefined;
  const payments = currentSale ? (derived.paymentsBySale.get(currentSale.id) || []) : [];
  const delivered = currentSale && (currentSale.status === 'open' || currentSale.status === 'paid');
  const warrantyStart = delivered ? dayOf(currentSale.deliveredAt || currentSale.date) : undefined;
  const branch = derived.branchById.get(unit.branchId);
  const claims = data.warranty_claims.filter((c) => !c.isDeleted && c.unitId === unit.id).sort((a, b) => b.date.localeCompare(a.date));
  const saleIds = new Set(sales.map((s) => s.id));
  const activityIds = [unit.id, ...sales.map((s) => s.id), invoice?.id];

  return (
    <Page>
      <PageHeader
        title={model ? `${model.brand} ${model.name}` : 'Scooter'}
        subtitle={
          <span className="font-mono">
            CH {unit.chassisNo} · MT {unit.motorNo}
          </span>
        }
        icon={<Bike className="h-5 w-5" />}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStickers(true)}>
              <QrCode className="mr-1.5 h-4 w-4" /> QR sticker
            </Button>
            {can.warrantyClaims && delivered && !unit.isDeleted && (
              <Button variant="outline" size="sm" onClick={() => navigate(`/warranty?unit=${unit.id}`)}>
                <ShieldCheck className="mr-1.5 h-4 w-4" /> Warranty claim
              </Button>
            )}
            {can.editUnit && !unit.isDeleted && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="mr-1.5 h-4 w-4" /> Edit
              </Button>
            )}
            {unit.status === 'in_stock' && !unit.isDeleted && can.sell && (
              <>
                <Button variant="outline" size="sm" onClick={() => navigate(`/sale?unit=${unit.id}&mode=booking`)}>
                  Book
                </Button>
                <Button size="sm" onClick={() => navigate(`/sale?unit=${unit.id}`)}>
                  <ShoppingCart className="mr-1.5 h-4 w-4" /> Sell
                </Button>
              </>
            )}
          </>
        }
      />

      {unit.isDeleted && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          This scooter was removed when its purchase invoice was cancelled.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              Scooter
              <UnitStatusBadge status={status} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Row label="Chassis no." mono>
              {unit.chassisNo}
            </Row>
            <Row label="Motor no." mono>
              {unit.motorNo}
            </Row>
            {unit.batterySerials.map((b, i) => (
              <Row key={i} label={`Battery serial${unit.batterySerials.length > 1 ? ` ${i + 1}` : ''}`} mono>
                {b}
              </Row>
            ))}
            <Row label="Controller serial" mono>
              {unit.controllerSerial}
            </Row>
            <Row label="Charger serial" mono>
              {unit.chargerSerial}
            </Row>
            <Row label="Key no.">{unit.keyNo}</Row>
            <Row label="Colour">{unit.color}</Row>
            <Row label="Year">{unit.year}</Row>
            <Row label="Condition">
              {unit.condition === 'used' ? (
                <Badge variant="outline" className="border-warning/40 text-warning">
                  Used
                </Badge>
              ) : (
                'New'
              )}
            </Row>
            <Row label="Branch">{branch?.name}</Row>
            <Row label="Stock-in date">{fmtDate(unit.stockInDate)}</Row>
            {unit.status === 'in_stock' && <Row label="Days in stock">{daysInStock(unit, derived.today)}</Row>}
            <Row label="Sale price">{rs(unit.salePrice)}</Row>
            {unit.notes && <p className="mt-2 whitespace-pre-line rounded bg-muted/50 p-2 text-sm text-muted-foreground">{unit.notes}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Model specs</CardTitle>
          </CardHeader>
          <CardContent>
            {model ? (
              <>
                <Row label="Category">{model.category}</Row>
                <Row label="Motor">{model.motorPowerW ? `${num(model.motorPowerW)} W${model.motorType ? ` · ${model.motorType}` : ''}` : undefined}</Row>
                <Row label="Battery">
                  {[model.batteryVoltageV && `${model.batteryVoltageV}V`, model.batteryCapacityAh && `${model.batteryCapacityAh}Ah`, model.batteryChemistry, model.batteriesPerScooter > 1 && `×${model.batteriesPerScooter}`]
                    .filter(Boolean)
                    .join(' ') || undefined}
                </Row>
                <Row label="Range">{model.rangeKm ? `${model.rangeKm} km` : undefined}</Row>
                <Row label="Top speed">{model.topSpeedKmh ? `${model.topSpeedKmh} km/h` : undefined}</Row>
                <Row label="Charging time">{model.chargingHours ? `${model.chargingHours} h` : undefined}</Row>
                <Row label="Brakes">{model.brakes}</Row>
                <Row label="Wheel size">{model.wheelSize}</Row>
                <Row label="Max load">{model.maxLoadKg ? `${model.maxLoadKg} kg` : undefined}</Row>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Model not found.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Cost</CardTitle>
          </CardHeader>
          <CardContent>
            <Row label={unit.condition === 'used' && tradeIn ? 'Trade-in value' : 'Purchase cost'}>{rs(cost.purchase)}</Row>
            <Row label="Share of extra costs">{rs(cost.extra)}</Row>
            <Row label="Linked expenses">{rs(cost.linked)}</Row>
            <div className="flex justify-between pt-2 text-sm font-semibold">
              <span>Total cost</span>
              <span className="tabular-nums">{rs(cost.total)}</span>
            </div>
            {linkedExpenses.length > 0 && (
              <div className="mt-3 space-y-1 rounded bg-muted/50 p-2 text-xs">
                {linkedExpenses.map((e) => (
                  <div key={e.id} className="flex justify-between gap-2">
                    <span>
                      {fmtDate(e.date)} · {e.category}
                      {e.note ? ` · ${e.note}` : ''}
                    </span>
                    <span className="tabular-nums">{rs(e.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Where it came from</CardTitle>
          </CardHeader>
          <CardContent>
            {invoice ? (
              <>
                <Row label="Supplier">{supplier ? <Link className="text-primary hover:underline" to={`/suppliers/${supplier.id}`}>{supplier.name}</Link> : '-'}</Row>
                <Row label="Purchase invoice">
                  <Link className="text-primary hover:underline" to={`/purchases/${invoice.id}`}>
                    {invoice.number}
                  </Link>
                  {invoice.status === 'cancelled' && <span className="ml-1 text-destructive">(cancelled)</span>}
                </Row>
                <Row label="Supplier invoice no.">{invoice.supplierInvoiceNo}</Row>
                <Row label="Invoice date">{fmtDate(invoice.date)}</Row>
                <Row label="Received by">{invoice.userName}</Row>
              </>
            ) : tradeIn ? (
              <>
                <Row label="Taken in on trade-in">{fmtDate(tradeIn.date)}</Row>
                <Row label="From customer">
                  {tradeInCustomer ? <Link className="text-primary hover:underline" to={`/customers/${tradeInCustomer.id}`}>{tradeInCustomer.name}</Link> : '-'}
                </Row>
                <Row label="Against sale">
                  {tradeInSale ? <Link className="text-primary hover:underline" to={`/sales/${tradeInSale.id}`}>{tradeInSale.number}</Link> : '-'}
                </Row>
                <Row label="Agreed value">{rs(tradeIn.agreedValue)}</Row>
                {tradeIn.conditionNotes && <Row label="Condition notes">{tradeIn.conditionNotes}</Row>}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Opening stock (entered at go-live{supplier ? `, supplier ${supplier.name}` : ''}).</p>
            )}
            {purchaseReturn && (
              <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">
                Returned to supplier on {fmtDate(purchaseReturn.date)} ({purchaseReturn.number}){purchaseReturn.reason ? `: ${purchaseReturn.reason}` : ''}.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{currentSale?.status === 'booked' ? 'Booking' : 'Sale'}</CardTitle>
          </CardHeader>
          <CardContent>
            {currentSale ? (
              <>
                <Row label={currentSale.status === 'booked' ? 'Booking' : 'Sale'}>
                  <Link className="text-primary hover:underline" to={`/sales/${currentSale.id}`}>
                    {currentSale.number}
                  </Link>{' '}
                  <SaleStatusBadge status={fin?.status || currentSale.status} />
                </Row>
                <Row label="Customer">
                  {customer ? (
                    <Link className="text-primary hover:underline" to={`/customers/${customer.id}`}>
                      {customer.name}
                    </Link>
                  ) : (
                    '-'
                  )}
                </Row>
                <Row label="Phone">{customer?.phone}</Row>
                <Row label={currentSale.status === 'booked' ? 'Booked on' : 'Sold on'}>{fmtDate(currentSale.date)}</Row>
                {currentSale.deliveredAt && <Row label="Delivered on">{fmtDate(currentSale.deliveredAt)}</Row>}
                <Row label="Payment mode">{PAYMENT_MODE_LABEL[currentSale.paymentMode]}</Row>
                <Row label="Salesperson">{currentSale.salespersonName}</Row>
                <Row label="Total">{rs(fin?.total ?? currentSale.total)}</Row>
                <Row label="Paid">{rs(fin?.paid || 0)}</Row>
                <Row label="Balance">
                  <span className={cn((fin?.balance || 0) > 0 && 'text-destructive')}>{rs(fin?.balance || 0)}</span>
                </Row>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{unit.status === 'in_stock' ? 'Not sold yet: available to sell or book.' : 'No open sale.'}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {currentSale && payments.length > 0 && (
        <Card className="mt-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Payments on {currentSale.number}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => {
                  const reversed = derived.reversedIds.has(p.id);
                  return (
                    <TableRow key={p.id} className={cn((reversed || p.reversalOfId) && 'text-muted-foreground')}>
                      <TableCell className="font-mono text-xs">
                        {p.receiptNo}
                        {reversed && <span className="ml-1 text-destructive">(reversed)</span>}
                      </TableCell>
                      <TableCell>{fmtDateTime(p.date)}</TableCell>
                      <TableCell className="capitalize">{p.reversalOfId ? 'Reversal' : p.kind.replace(/_/g, ' ')}</TableCell>
                      <TableCell>{p.userName}</TableCell>
                      <TableCell className={cn('text-right tabular-nums', p.direction === 'out' || p.reversalOfId ? 'text-destructive' : '')}>
                        {p.direction === 'out' || p.reversalOfId ? '-' : ''}
                        {rs(p.amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        <ReceiptPrintButton payment={p} size="icon" />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Warranty</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {!model?.warranty.length ? (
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
                  {model.warranty.map((w, i) => {
                    const months = (w.months || 0) + (w.extraMonths || 0);
                    const end = warrantyStart && months ? addPeriods(warrantyStart, months, 'monthly') : undefined;
                    const expired = end ? end < derived.today : false;
                    return (
                      <TableRow key={i}>
                        <TableCell className="font-medium">{w.part}</TableCell>
                        <TableCell>
                          {w.months}
                          {w.extraMonths ? ` + ${w.extraMonths}` : ''} months
                        </TableCell>
                        <TableCell>{w.km ? `${num(w.km)} km` : '-'}</TableCell>
                        <TableCell className={cn(expired && 'text-destructive')}>{end ? `${fmtDate(end)}${expired ? ' (ended)' : ''}` : 'Starts on delivery'}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            {warrantyStart && <p className="mt-2 text-xs text-muted-foreground">Warranty started on delivery, {fmtDate(warrantyStart)}.</p>}
            {claims.length > 0 && (
              <div className="mt-4 border-t pt-3">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Warranty claims</p>
                <div className="space-y-1.5">
                  {claims.map((c) => (
                    <Link key={c.id} to="/warranty" className="flex items-center justify-between gap-3 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
                      <span>
                        <span className="font-mono text-xs">{c.number}</span> · {c.part} · {fmtDate(c.date)}
                      </span>
                      <ClaimStatusBadge status={c.status} />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Photos</CardTitle>
          </CardHeader>
          <CardContent>
            <AttachmentsPanel ownerType="unit" ownerId={unit.id} kinds={['photo', 'document']} readOnly={unit.isDeleted} />
          </CardContent>
        </Card>
      </div>

      {sales.length > 1 && (
        <Card className="mt-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">All sales and bookings of this scooter</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No.</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.map((s) => (
                  <TableRow key={s.id} className="cursor-pointer" onClick={() => navigate(`/sales/${s.id}`)}>
                    <TableCell className="font-mono text-xs">{s.number}</TableCell>
                    <TableCell>{fmtDate(s.date)}</TableCell>
                    <TableCell>{derived.customerById.get(s.customerId)?.name || '-'}</TableCell>
                    <TableCell>
                      <SaleStatusBadge status={derived.saleFin.get(s.id)?.status || s.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{rs(s.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <RecordActivity ids={activityIds} limit={50}>
        {(activity) => activity.length > 0 && (
        <Card className="mt-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {activity.map((a) => (
              <div key={a.id} className="flex flex-wrap justify-between gap-2 border-b border-border/50 py-1 last:border-0">
                <span>{a.summary}</span>
                <span className="text-xs text-muted-foreground">
                  {a.userName} · {fmtDateTime(a.at)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
        )}
      </RecordActivity>

      <UnitEditDialog unit={editing ? unit : null} onOpenChange={(o) => !o && setEditing(false)} />
      <QrStickerDialog units={[unit]} open={stickers} onOpenChange={setStickers} />
    </Page>
  );
}
