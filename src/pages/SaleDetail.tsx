import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Bike, MessageCircle, MessageSquare, PackageCheck, ReceiptText, RotateCcw, Undo2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  EmptyState,
  Field,
  InstallmentBadge,
  Page,
  PageHeader,
  REGISTRATION_LABEL,
  RegistrationBadge,
  SaleStatusBadge,
} from '@/components/showroom/common';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { ReceivePaymentDialog, ReversePaymentDialog } from '@/components/showroom/PaymentDialogs';
import { ReceiptPrintButton, SaleDocsMenu } from '@/components/showroom/printing';
import { CancelBookingDialog, DeliverBookingDialog, ReturnSaleDialog } from '@/components/showroom/sales/SaleActionDialogs';
import { ScooterCard } from '@/components/showroom/sales/ScooterCard';
import { modelSpecs } from '@/components/showroom/sales/scooterSpecs';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_METHOD_LABEL, PAYMENT_MODE_LABEL, SALE_STATUS_LABEL, revenueDate } from '@/lib/showroom/derive';
import { fmtDate, fmtDateTime, round2, rs } from '@/lib/showroom/format';
import { fillTemplate, openWhatsApp } from '@/lib/showroom/messaging';
import { cn } from '@/lib/utils';
import type { Payment, PaymentKind, Registration, RegistrationStatus } from '@/types/showroom';

const KIND_LABEL: Record<PaymentKind, string> = {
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

export default function SaleDetail() {
  const { id = '' } = useParams();
  const { data, derived, settings, logMessage } = useShowroom();
  const { can } = useAuth();
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [reversing, setReversing] = useState<Payment | null>(null);

  const sale = derived.saleById.get(id);
  const payments = useMemo(() => (sale ? derived.paymentsBySale.get(sale.id) || [] : []), [derived, sale]);
  const activity = useMemo(() => {
    if (!sale) return [];
    const ids = new Set([sale.id, ...payments.map((p) => p.id)]);
    return data.audit_log.filter((a) => !a.isDeleted && ids.has(a.recordId)).sort((a, b) => b.at.localeCompare(a.at));
  }, [data.audit_log, payments, sale]);

  if (!sale) {
    return (
      <Page>
        <EmptyState
          icon={<ReceiptText className="h-8 w-8" />}
          title="Sale not found"
          text="It may have been made on another device that has not synced yet."
          action={
            <Button asChild variant="outline">
              <Link to="/sales">Back to sales</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  const fin = derived.saleFin.get(sale.id);
  const status = fin?.status || sale.status;
  const customer = derived.customerById.get(sale.customerId);
  const unitLine = sale.lines.find((l) => l.kind === 'unit');
  const unit = unitLine?.unitId ? derived.unitById.get(unitLine.unitId) : undefined;
  const bookedModel = !unit ? derived.modelById.get(unitLine?.modelId || sale.bookingModelId || '') : undefined;
  const installments = derived.installmentsBySale.get(sale.id) || [];
  const tradeIn = sale.tradeInId ? data.trade_ins.find((t) => t.id === sale.tradeInId) : undefined;
  const registration = data.registrations.find((r) => !r.isDeleted && (r.id === sale.registrationId || r.saleId === sale.id));
  const plan = sale.plan;
  const isOpen = status === 'open' || status === 'booked';
  const nextInst = installments.find((i) => (derived.instFin.get(i.id)?.remaining || 0) > 0.5);
  const lineCost = sale.lines.reduce((t, l) => t + (l.cost || 0), 0);
  const effective = payments.filter((p) => !p.reversalOfId && !derived.reversedIds.has(p.id));
  const creditUsed = effective.filter((p) => p.kind === 'credit_applied').reduce((t, p) => t + p.amount, 0);
  const moneyPaid = round2((fin?.paid || 0) - creditUsed - (tradeIn && effective.some((p) => p.kind === 'trade_in') ? tradeIn.agreedValue : 0));
  const modelName = unit ? derived.modelById.get(unit.modelId) : bookedModel;
  const modelLabel = modelName ? `${modelName.brand} ${modelName.name}` : 'your purchase';

  const reminderText = () => {
    const name = customer?.name || '';
    if (nextInst) {
      const f = derived.instFin.get(nextInst.id);
      const template = f?.state === 'overdue' ? settings.messaging.overdueTemplate : settings.messaging.reminderTemplate;
      return fillTemplate(template, {
        name,
        seq: nextInst.seq,
        amount: rs(f?.remaining || 0),
        model: modelLabel,
        date: fmtDate(nextInst.dueDate),
        store: settings.storeName,
      });
    }
    return `Dear ${name}, the balance of ${rs(fin?.balance || 0)} for ${modelLabel} (${sale.number}) ${
      sale.promisedDate ? `is due on ${fmtDate(sale.promisedDate)}` : 'is pending'
    }. Please clear it at your earliest. - ${settings.storeName}`;
  };

  const sendReminder = (channel: 'whatsapp' | 'sms') => {
    if (!customer?.phone) {
      toast.error('This customer has no phone number.');
      return;
    }
    const text = reminderText();
    if (channel === 'whatsapp') {
      openWhatsApp(customer.phone, text);
      void logMessage({ channel, recipient: customer.phone, customerId: customer.id, text, status: 'opened', relatedType: 'sale', relatedId: sale.id });
    } else {
      void logMessage({ channel, recipient: customer.phone, customerId: customer.id, text, status: 'queued', relatedType: 'sale', relatedId: sale.id });
      toast.info(settings.messaging.smsEnabled ? 'SMS queued.' : 'SMS queued. Automatic sending is switched on later in Settings > Messaging.');
    }
  };

  return (
    <Page>
      <div className="mb-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/sales">
            <ArrowLeft className="mr-1 h-4 w-4" /> Sales
          </Link>
        </Button>
      </div>
      <PageHeader
        title={`${status === 'booked' || status === 'cancelled' ? 'Booking' : 'Sale'} ${sale.number}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <SaleStatusBadge status={status} />
            <span>{PAYMENT_MODE_LABEL[sale.paymentMode]}</span>
            <span>· {fmtDateTime(sale.date)}</span>
            {sale.deliveredAt && sale.deliveredAt !== sale.date && <span>· delivered {fmtDate(sale.deliveredAt)}</span>}
            <span>· by {sale.salespersonName}</span>
          </span>
        }
        actions={
          <>
            {isOpen && can.receivePayments && (fin?.balance || 0) > 0 && (
              <Button onClick={() => setReceiveOpen(true)}>
                <Wallet className="mr-1.5 h-4 w-4" /> Receive payment
              </Button>
            )}
            {status === 'booked' && can.sell && (
              <Button onClick={() => setDeliverOpen(true)}>
                <PackageCheck className="mr-1.5 h-4 w-4" /> Deliver
              </Button>
            )}
            {isOpen && (fin?.balance || 0) > 0 && customer?.phone && (
              <>
                <Button variant="outline" onClick={() => sendReminder('whatsapp')} title="Send a WhatsApp reminder">
                  <MessageCircle className="mr-1.5 h-4 w-4" /> Remind
                </Button>
                <Button variant="ghost" size="icon" onClick={() => sendReminder('sms')} title="Queue an SMS reminder">
                  <MessageSquare className="h-4 w-4" />
                </Button>
              </>
            )}
            <SaleDocsMenu sale={sale} variant="outline" size="default" />
            {status === 'booked' && can.cancelBooking && (
              <Button variant="outline" className="text-destructive" onClick={() => setCancelOpen(true)}>
                <Ban className="mr-1.5 h-4 w-4" /> Cancel booking
              </Button>
            )}
            {(status === 'open' || status === 'paid') && can.returnSale && (
              <Button variant="outline" className="text-destructive" onClick={() => setReturnOpen(true)}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> Return
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat label="Total" value={rs((fin?.total || 0) + (fin?.lateFees || 0))} hint={fin?.lateFees ? `incl. late fees ${rs(fin.lateFees)}` : undefined} />
        <MiniStat label="Paid" value={rs(fin?.paid || 0)} tone="good" />
        <MiniStat label="Balance" value={rs(fin?.balance || 0)} tone={(fin?.balance || 0) > 0 ? 'bad' : undefined} />
        <MiniStat
          label={nextInst ? `Next: installment ${nextInst.seq}` : sale.promisedDate ? 'Promised date' : 'Status'}
          value={nextInst ? rs(derived.instFin.get(nextInst.id)?.remaining || 0) : sale.promisedDate ? fmtDate(sale.promisedDate) : status === 'paid' ? 'Paid in full' : SALE_STATUS_LABEL[status]}
          hint={nextInst ? `due ${fmtDate(nextInst.dueDate)}` : undefined}
        />
      </div>

      {(sale.returnInfo || sale.cancelInfo) && (
        <Card className="mb-4 border-destructive/30 bg-destructive/5">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-1 p-4 text-sm">
            <span className="flex items-center gap-1.5 font-medium text-destructive">
              <Undo2 className="h-4 w-4" /> {sale.returnInfo ? 'Returned' : 'Booking cancelled'} on {fmtDate((sale.returnInfo || sale.cancelInfo)!.date)}
            </span>
            {sale.returnInfo && <span>Deduction kept: {rs(sale.returnInfo.deduction)}</span>}
            {sale.cancelInfo && <span>Advance kept: {rs(sale.cancelInfo.forfeit)}</span>}
            <span>By {(sale.returnInfo || sale.cancelInfo)!.userName}</span>
            {(sale.returnInfo || sale.cancelInfo)!.reason && <span className="text-muted-foreground">Reason: {(sale.returnInfo || sale.cancelInfo)!.reason}</span>}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Customer</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {customer ? (
                  <>
                    <Link to={`/customers/${customer.id}`} className="font-semibold hover:underline">
                      {customer.name}
                    </Link>
                    {customer.fatherName && <div className="text-muted-foreground">s/o {customer.fatherName}</div>}
                    {customer.phone && <div>{customer.phone}</div>}
                    {customer.cnic && <div className="font-mono text-xs">{customer.cnic}</div>}
                    {customer.address && <div className="text-xs text-muted-foreground">{customer.address}</div>}
                    <div className="pt-1 text-xs">
                      Account balance:{' '}
                      {(() => {
                        const b = derived.customerBalance.get(customer.id) || 0;
                        return <b className={cn(b > 0 ? 'text-destructive' : b < 0 ? 'text-success' : '')}>{b < 0 ? `credit ${rs(-b)}` : rs(b)}</b>;
                      })()}
                    </div>
                  </>
                ) : (
                  <span className="text-muted-foreground">Unknown customer</span>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Bike className="h-4 w-4" /> Scooter
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {unit ? (
                  <ScooterCard unit={unit} showCost={can.seeCost} />
                ) : bookedModel ? (
                  <div className="space-y-1">
                    <div className="font-semibold">
                      {bookedModel.brand} {bookedModel.name}
                      {sale.bookingColor && ` · ${sale.bookingColor}`}
                    </div>
                    <div className="text-xs text-muted-foreground">{modelSpecs(bookedModel)}</div>
                    <div className="text-xs text-warning">Model booked; the scooter is chosen at delivery.</div>
                  </div>
                ) : (
                  <span className="text-muted-foreground">Parts / counter sale</span>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Items</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Discount</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      {can.seeCost && <TableHead className="text-right">Cost</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sale.lines.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>
                          {l.description}
                          {l.kind === 'free' && <span className="ml-1.5 rounded bg-success/15 px-1.5 text-[11px] font-medium text-success">FREE</span>}
                          {l.kind === 'charge' && <span className="ml-1.5 text-xs text-muted-foreground">(charge)</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.kind === 'free' ? '-' : rs(l.price)}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.discount ? rs(l.discount) : '-'}</TableCell>
                        <TableCell className="text-right tabular-nums">{rs(l.price * l.qty - (l.discount || 0))}</TableCell>
                        {can.seeCost && <TableCell className="text-right tabular-nums text-muted-foreground">{l.cost ? rs(l.cost) : '-'}</TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="ml-auto mt-3 max-w-xs space-y-1 text-sm">
                <SumRow label="Items" value={rs(sale.subtotal)} />
                {sale.chargesTotal > 0 && <SumRow label="Charges" value={rs(sale.chargesTotal)} />}
                {sale.discount > 0 && <SumRow label="Discount" value={`- ${rs(sale.discount)}`} />}
                {sale.markupAmount > 0 && <SumRow label={`Markup ${plan?.markupPct || 0}%`} value={rs(sale.markupAmount)} />}
                <SumRow label="Total" value={rs(sale.total)} strong />
                {fin && fin.lateFees > 0 && <SumRow label="Late fees" value={rs(fin.lateFees)} />}
                {tradeIn && <SumRow label="Trade-in" value={`- ${rs(tradeIn.agreedValue)}`} />}
                {creditUsed > 0 && <SumRow label="Customer credit used" value={`- ${rs(creditUsed)}`} />}
                <SumRow label="Money paid" value={`- ${rs(Math.max(0, moneyPaid))}`} />
                <SumRow label="Balance" value={rs(fin?.balance || 0)} strong />
                {can.seeProfit && sale.status !== 'booked' && sale.status !== 'cancelled' && (
                  <SumRow label="Gross profit (admin)" value={rs(round2(sale.total - lineCost))} />
                )}
              </div>
            </CardContent>
          </Card>

          {plan && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Installment plan</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm md:grid-cols-4">
                  <Info label="Down payment" value={rs(plan.downPayment)} />
                  <Info label="Installments" value={`${plan.count} × ${rs(plan.installmentAmount)} ${plan.frequency}`} />
                  <Info label="Markup" value={plan.markupPct ? `${plan.markupPct}% (${rs(plan.markupAmount)})` : 'None'} />
                  <Info
                    label="Late fee"
                    value={plan.lateFeeEnabled ? `${plan.lateFeeType === 'percent' ? `${plan.lateFeeValue}%` : rs(plan.lateFeeValue)} after ${plan.graceDays} day(s)` : 'Off'}
                  />
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>No.</TableHead>
                        <TableHead>Due date</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">Late fee</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Remaining</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {installments.map((i) => {
                        const f = derived.instFin.get(i.id);
                        return (
                          <TableRow key={i.id}>
                            <TableCell>{i.seq}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {fmtDate(i.dueDate)}
                              {f && f.daysLate > 0 && <span className="ml-1 text-xs text-destructive">({f.daysLate}d late)</span>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{rs(i.amount)}</TableCell>
                            <TableCell className="text-right tabular-nums">{i.lateFee ? rs(i.lateFee) : '-'}</TableCell>
                            <TableCell className="text-right tabular-nums">{rs(f?.paid || 0)}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums">{rs(f?.remaining || 0)}</TableCell>
                            <TableCell>{f && <InstallmentBadge state={f.state} partial={f.isPartial} />}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {(plan.guarantor || plan.chequeNumbers?.length) && (
                  <div className="space-y-3 rounded-lg border p-3">
                    {plan.guarantor && (
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm md:grid-cols-3">
                        <Info label="Guarantor" value={plan.guarantor.name} />
                        <Info label="CNIC" value={plan.guarantor.cnic || '-'} />
                        <Info label="Phone" value={plan.guarantor.phone || '-'} />
                        <Info label="Relation" value={plan.guarantor.relation || '-'} />
                        <Info label="Address" value={plan.guarantor.address || '-'} />
                      </div>
                    )}
                    {plan.chequeNumbers?.length ? <Info label="Post-dated cheques" value={plan.chequeNumbers.join(', ')} /> : null}
                    {plan.guarantor && <AttachmentsPanel ownerType="guarantor" ownerId={sale.id} kinds={['cnic_front', 'cnic_back', 'document']} title="Guarantor CNIC and documents" />}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Receipts and payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Receipt</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Applied to</TableHead>
                        <TableHead>By</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.map((p) => {
                        const reversed = derived.reversedIds.has(p.id);
                        const original = p.reversalOfId ? derived.paymentById.get(p.reversalOfId) : undefined;
                        const toSale = (p.allocations || []).filter((a) => a.saleId === sale.id);
                        const instSeqs = toSale
                          .map((a) => (a.installmentId ? installments.find((i) => i.id === a.installmentId)?.seq : undefined))
                          .filter((x): x is number => x !== undefined);
                        const appliedAmount = toSale.reduce((t, a) => t + a.amount, 0);
                        const canReverse = can.reversePayment && !p.reversalOfId && !reversed && p.kind !== 'trade_in';
                        return (
                          <TableRow key={p.id} className={cn(reversed && 'text-muted-foreground line-through', p.reversalOfId && 'bg-destructive/5')}>
                            <TableCell className="font-mono text-xs">{p.receiptNo}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{fmtDateTime(p.date)}</TableCell>
                            <TableCell className="text-xs">
                              {p.reversalOfId ? (
                                <span className="text-destructive no-underline">Reversal of {original?.receiptNo}</span>
                              ) : (
                                KIND_LABEL[p.kind]
                              )}
                              {p.reversalReason && <div className="text-xs text-muted-foreground">{p.reversalReason}</div>}
                            </TableCell>
                            <TableCell className="text-xs">
                              {p.splits.length
                                ? p.splits.map((s, i) => (
                                    <div key={i}>
                                      {PAYMENT_METHOD_LABEL[s.method]}
                                      {s.reference ? ` · ${s.reference}` : ''}
                                      {p.splits.length > 1 ? ` ${rs(s.amount)}` : ''}
                                    </div>
                                  ))
                                : '-'}
                            </TableCell>
                            <TableCell className={cn('text-right tabular-nums', p.direction === 'out' && 'text-destructive')}>
                              {p.direction === 'out' ? '- ' : ''}
                              {rs(p.amount)}
                            </TableCell>
                            <TableCell className="text-xs">
                              {appliedAmount > 0 ? (
                                <>
                                  {instSeqs.length ? `Inst. ${instSeqs.join(', ')}` : 'Balance'}
                                  {Math.abs(appliedAmount - p.amount) > 0.5 && ` (${rs(appliedAmount)})`}
                                </>
                              ) : p.direction === 'out' ? (
                                'Paid back'
                              ) : (
                                'Customer credit'
                              )}
                            </TableCell>
                            <TableCell className="text-xs">{p.userName}</TableCell>
                            <TableCell className="whitespace-nowrap text-right">
                              <ReceiptPrintButton payment={p} size="icon" />
                              {canReverse && (
                                <Button variant="ghost" size="icon" title="Reverse receipt" onClick={() => setReversing(p)}>
                                  <Undo2 className="h-4 w-4" />
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {tradeIn && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Trade-in (old scooter)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <div className="font-medium">
                  {(() => {
                    const m = derived.modelById.get(tradeIn.modelId);
                    return m ? `${m.brand} ${m.name}` : 'Scooter';
                  })()}{' '}
                  · {tradeIn.color}
                  {tradeIn.year ? ` · ${tradeIn.year}` : ''}
                </div>
                <div className="font-mono text-xs">CH {tradeIn.chassisNo}</div>
                <div className="font-mono text-xs">MT {tradeIn.motorNo}</div>
                {tradeIn.conditionNotes && <div className="text-xs text-muted-foreground">{tradeIn.conditionNotes}</div>}
                <div>
                  Agreed value: <b>{rs(tradeIn.agreedValue)}</b>
                </div>
                <Link to={`/stock/units/${tradeIn.unitId}`} className="text-xs text-primary hover:underline">
                  Open the used scooter in stock
                </Link>
              </CardContent>
            </Card>
          )}

          {registration && <RegistrationCard key={registration.updatedAt} registration={registration} />}

          {sale.notes && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Notes</CardTitle>
              </CardHeader>
              <CardContent className="whitespace-pre-line text-sm">{sale.notes}</CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Documents</CardTitle>
            </CardHeader>
            <CardContent>
              <AttachmentsPanel ownerType="sale" ownerId={sale.id} kinds={['document', 'photo']} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity recorded.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {activity.slice(0, 30).map((a) => (
                    <li key={a.id} className="border-l-2 border-primary/30 pl-2">
                      <div>{a.summary}</div>
                      <div className="text-muted-foreground">
                        {fmtDateTime(a.at)} · {a.userName}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">Revenue date: {fmtDate(revenueDate(sale))}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {customer && <ReceivePaymentDialog open={receiveOpen} onOpenChange={setReceiveOpen} customerId={customer.id} saleId={sale.id} />}
      {status === 'booked' && <DeliverBookingDialog sale={sale} open={deliverOpen} onOpenChange={setDeliverOpen} />}
      {status === 'booked' && <CancelBookingDialog sale={sale} open={cancelOpen} onOpenChange={setCancelOpen} />}
      {(status === 'open' || status === 'paid') && <ReturnSaleDialog sale={sale} open={returnOpen} onOpenChange={setReturnOpen} />}
      <ReversePaymentDialog payment={reversing} onOpenChange={(o) => !o && setReversing(null)} />
    </Page>
  );
}

function MiniStat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card>
      <CardContent className="p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={cn('mt-0.5 text-lg font-bold tabular-nums', tone === 'good' && 'text-success', tone === 'bad' && 'text-destructive')}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function SumRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-3', strong && 'border-t pt-1 font-semibold')}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

const REG_STATUSES: RegistrationStatus[] = ['pending', 'applied', 'received', 'handed'];

function RegistrationCard({ registration }: { registration: Registration }) {
  const { updateRegistration } = useShowroom();
  const [status, setStatus] = useState<RegistrationStatus>(registration.status);
  const [regNo, setRegNo] = useState(registration.registrationNo || '');
  const [plateNo, setPlateNo] = useState(registration.plateNo || '');
  const [busy, setBusy] = useState(false);
  const dirty = status !== registration.status || regNo !== (registration.registrationNo || '') || plateNo !== (registration.plateNo || '');

  const save = async () => {
    setBusy(true);
    try {
      await updateRegistration(registration.id, { status, registrationNo: regNo.trim() || undefined, plateNo: plateNo.trim() || undefined });
      toast.success('Registration updated');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 text-sm">
          Registration & number plate
          <RegistrationBadge status={registration.status} />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <span>Fee: {rs(registration.registrationFee)}</span>
          <span>Plate: {rs(registration.plateCharge)}</span>
          {registration.appliedDate && <span>Applied {fmtDate(registration.appliedDate)}</span>}
          {registration.receivedDate && <span>Received {fmtDate(registration.receivedDate)}</span>}
          {registration.handedDate && <span>Handed {fmtDate(registration.handedDate)}</span>}
        </div>
        <Field label="Status">
          <Select value={status} onValueChange={(v) => setStatus(v as RegistrationStatus)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REG_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {REGISTRATION_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Registration no.">
            <Input value={regNo} onChange={(e) => setRegNo(e.target.value)} />
          </Field>
          <Field label="Plate no.">
            <Input value={plateNo} onChange={(e) => setPlateNo(e.target.value)} />
          </Field>
        </div>
        {dirty && (
          <Button size="sm" className="w-full" onClick={() => void save()} disabled={busy}>
            Save registration
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
