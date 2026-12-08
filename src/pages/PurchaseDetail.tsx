import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Banknote, Package, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { EmptyState, Field, Page, PageHeader, StatTile, UnitStatusBadge } from '@/components/showroom/common';
import { PaymentSplitsEditor, defaultSplit, splitsTotal } from '@/components/showroom/PaymentSplitsEditor';
import { PurchasePrintButton, ReceiptPrintButton } from '@/components/showroom/printing';
import { QrStickerDialog } from '@/components/showroom/stock/QrStickerDialog';
import { PAYMENT_METHOD_LABEL, unitStatusOf } from '@/lib/showroom/derive';
import { cmpText, fmtDate, fmtDateTime, rs, todayStr } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import { RecordActivity } from '@/components/showroom/RecordActivity';
import type { PaymentSplit, PurchaseInvoice, ScooterUnit } from '@/types/showroom';

export default function PurchaseDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, derived, accounts } = useShowroom();
  const { can } = useAuth();
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [stickers, setStickers] = useState<ScooterUnit[] | null>(null);

  const inv = data.purchase_invoices.find((p) => p.id === id && !p.isDeleted);
  if (!inv) {
    return (
      <Page>
        <EmptyState icon={<Package className="h-10 w-10" />} title="Purchase invoice not found" action={<Button onClick={() => navigate('/purchases')}>Back to purchases</Button>} />
      </Page>
    );
  }

  const supplier = derived.supplierById.get(inv.supplierId) || data.suppliers.find((s) => s.id === inv.supplierId);
  const supplierBalance = derived.supplierBalance.get(inv.supplierId) || 0;
  const unitsOf = (ids: string[] = []) => ids.map((uid) => derived.unitById.get(uid) || data.units.find((u) => u.id === uid)).filter((u): u is ScooterUnit => !!u);
  const allUnits = inv.lines.flatMap((l) => unitsOf(l.unitIds));
  const liveUnits = allUnits.filter((u) => !u.isDeleted);
  // Only this supplier's payments are looked at (a reversal is filed under the same supplier).
  const payments = (derived.paymentsByParty.get(inv.supplierId) || [])
    .filter((p) => p.purchaseInvoiceId === inv.id || (p.reversalOfId && derived.paymentById.get(p.reversalOfId)?.purchaseInvoiceId === inv.id))
    .sort((a, b) => cmpText(a.date, b.date));
  const paidOnInvoice = payments
    .filter((p) => !p.reversalOfId && !derived.reversedIds.has(p.id))
    .reduce((t, p) => t + p.amount, 0);
  const extraAccount = inv.extraCostsAccountId ? derived.accountById.get(inv.extraCostsAccountId) : undefined;
  const notInStock = liveUnits.filter((u) => u.status !== 'in_stock');
  const activityIds = [inv.id, ...payments.map((p) => p.id)];
  const cancelled = inv.status === 'cancelled';

  return (
    <Page>
      <PageHeader
        title={`Purchase ${inv.number}`}
        subtitle={
          <>
            {fmtDate(inv.date)} · {supplier?.name || 'Supplier'}
            {inv.supplierInvoiceNo ? ` · supplier invoice ${inv.supplierInvoiceNo}` : ''}
          </>
        }
        icon={<Package className="h-5 w-5" />}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate('/purchases')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Purchases
            </Button>
            <PurchasePrintButton invoice={inv} />
            {liveUnits.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setStickers(liveUnits)}>
                <QrCode className="mr-1.5 h-4 w-4" /> QR stickers
              </Button>
            )}
            {!cancelled && can.purchase && (
              <Button size="sm" onClick={() => setPaying(true)}>
                <Banknote className="mr-1.5 h-4 w-4" /> Pay supplier
              </Button>
            )}
            {!cancelled && can.cancelPurchase && (
              <Button variant="outline" size="sm" className="text-destructive" onClick={() => setCancelling(true)}>
                <Ban className="mr-1.5 h-4 w-4" /> Cancel invoice
              </Button>
            )}
          </>
        }
      />

      {cancelled && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          This invoice was cancelled{inv.cancelReason ? `: ${inv.cancelReason}` : ''}. Its scooters were removed from stock and it no longer counts in the supplier balance.
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Invoice total" value={rs(inv.total)} hint={`Goods ${rs(inv.subtotal)}${inv.extraCostTotal ? ` + extra ${rs(inv.extraCostTotal)}` : ''}`} />
        <StatTile label="Paid against this invoice" value={rs(paidOnInvoice)} />
        <StatTile
          label="Supplier balance (all invoices)"
          value={rs(Math.abs(supplierBalance))}
          hint={supplierBalance >= 0 ? 'We owe them' : 'They owe us'}
          tone={supplierBalance > 0 ? 'bad' : 'good'}
          onClick={supplier ? () => navigate(`/suppliers/${supplier.id}`) : undefined}
        />
        <StatTile label="Scooters" value={liveUnits.length} hint={`${liveUnits.filter((u) => u.status === 'in_stock').length} still in stock`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Lines</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {inv.lines.map((l) => {
              const units = unitsOf(l.unitIds);
              return (
                <div key={l.id} className="rounded-lg border">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 px-3 py-2 text-sm">
                    <span className="font-medium">
                      {l.kind === 'part' ? (derived.partById.get(l.partId || '')?.name || l.description) : l.description}
                      <span className="ml-2 text-muted-foreground">
                        {l.qty} × {rs(l.unitCost)}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">{rs(l.qty * l.unitCost)}</span>
                  </div>
                  {units.length > 0 && (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Chassis no.</TableHead>
                            <TableHead>Motor no.</TableHead>
                            <TableHead>Battery</TableHead>
                            <TableHead>Colour</TableHead>
                            <TableHead>Year</TableHead>
                            <TableHead className="text-right">Extra share</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {units.map((u) => (
                            <TableRow key={u.id} className={cn('cursor-pointer', u.isDeleted && 'text-muted-foreground line-through')} onClick={() => navigate(`/stock/units/${u.id}`)}>
                              <TableCell className="font-mono text-xs">{u.chassisNo}</TableCell>
                              <TableCell className="font-mono text-xs">{u.motorNo}</TableCell>
                              <TableCell className="font-mono text-xs">{u.batterySerials.join(', ')}</TableCell>
                              <TableCell>{u.color}</TableCell>
                              <TableCell>{u.year}</TableCell>
                              <TableCell className="text-right tabular-nums">{rs(u.extraCost)}</TableCell>
                              <TableCell>{u.isDeleted ? <Badge variant="outline">Removed</Badge> : <UnitStatusBadge status={unitStatusOf(u, derived)} />}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="ml-auto max-w-xs space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Goods</span>
                <span className="tabular-nums">{rs(inv.subtotal)}</span>
              </div>
              {inv.extraCosts.map((x, i) => (
                <div key={i} className="flex justify-between text-muted-foreground">
                  <span>{x.label}</span>
                  <span className="tabular-nums">{rs(x.amount)}</span>
                </div>
              ))}
              {inv.extraCostTotal > 0 && (
                <p className="text-xs text-muted-foreground">
                  {inv.extraCostsPaidTo === 'supplier' ? 'Extra costs are on the supplier\'s bill.' : `Extra costs were paid separately${extraAccount ? ` from ${extraAccount.name}` : ''}.`} They are spread over the
                  scooters' cost.
                </p>
              )}
              <div className="flex justify-between border-t pt-1 font-bold">
                <span>Added to supplier balance</span>
                <span className="tabular-nums">{rs(inv.total)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Supplier</span>
                {supplier ? (
                  <Link to={`/suppliers/${supplier.id}`} className="font-medium text-primary hover:underline">
                    {supplier.name}
                  </Link>
                ) : (
                  '-'
                )}
              </div>
              {supplier?.phone && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Phone</span>
                  <span>{supplier.phone}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Payment terms</span>
                <span>{inv.paymentTerms || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Due date</span>
                <span className={cn(inv.dueDate && inv.dueDate < derived.today && supplierBalance > 0 && 'text-destructive')}>{fmtDate(inv.dueDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Branch</span>
                <span>{derived.branchById.get(inv.branchId)?.name || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Entered by</span>
                <span>{inv.userName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Entered on</span>
                <span>{fmtDateTime(inv.createdAt)}</span>
              </div>
              {inv.notes && <p className="rounded bg-muted/50 p-2 text-muted-foreground">{inv.notes}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Payments on this invoice</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {payments.length === 0 && <p className="text-muted-foreground">None. Payments to the supplier can also be made from the supplier page.</p>}
              {payments.map((p) => {
                const reversed = derived.reversedIds.has(p.id);
                return (
                  <div key={p.id} className={cn('flex items-center justify-between gap-2 rounded border p-2', (reversed || p.reversalOfId) && 'text-muted-foreground')}>
                    <div className="min-w-0">
                      <div className="font-mono text-xs">
                        {p.receiptNo}
                        {reversed && <span className="ml-1 text-destructive">reversed</span>}
                        {p.reversalOfId && <span className="ml-1">reversal</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDate(p.date)} · {p.splits.map((s) => PAYMENT_METHOD_LABEL[s.method]).join(' + ') || '-'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-semibold tabular-nums">
                        {p.reversalOfId ? '-' : ''}
                        {rs(p.amount)}
                      </span>
                      <ReceiptPrintButton payment={p} size="icon" />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <RecordActivity ids={activityIds}>
            {(activity) => activity.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-xs">
                {activity.map((a) => (
                  <div key={a.id} className="border-b border-border/50 py-1 last:border-0">
                    <div>{a.summary}</div>
                    <div className="text-muted-foreground">
                      {a.userName} · {fmtDateTime(a.at)}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
            )}
          </RecordActivity>
        </div>
      </div>

      <PaySupplierDialog open={paying} onOpenChange={setPaying} invoice={inv} suggested={Math.max(0, Math.min(inv.total - paidOnInvoice, supplierBalance))} accountsReady={accounts.length > 0} />
      <CancelPurchaseDialog open={cancelling} onOpenChange={setCancelling} invoice={inv} blocked={notInStock.length} />
      <QrStickerDialog units={stickers || []} open={!!stickers} onOpenChange={(o) => !o && setStickers(null)} />
    </Page>
  );
}

function PaySupplierDialog({
  open,
  onOpenChange,
  invoice,
  suggested,
  accountsReady,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoice: PurchaseInvoice;
  suggested: number;
  accountsReady: boolean;
}) {
  const { accounts, paySupplier, derived } = useShowroom();
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setSplits([defaultSplit(accounts, Math.round(suggested))]);
      setNote('');
      setDate(todayStr());
    }
  }

  const submit = async () => {
    setBusy(true);
    try {
      const p = await paySupplier({ supplierId: invoice.supplierId, splits, purchaseInvoiceId: invoice.id, note: note || `Payment for ${invoice.number}`, date });
      toast.success(`Voucher ${p.receiptNo} saved: ${rs(p.amount)}`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pay supplier for {invoice.number}</DialogTitle>
          <DialogDescription>
            {derived.supplierById.get(invoice.supplierId)?.name} · we owe {rs(Math.max(0, derived.supplierBalance.get(invoice.supplierId) || 0))} in all
          </DialogDescription>
        </DialogHeader>
        {!accountsReady && <p className="text-sm text-destructive">Add a cash or bank account in Settings first.</p>}
        <PaymentSplitsEditor value={splits} onChange={setSplits} target={suggested || undefined} />
        <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
          <Field label="Date">
            <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Payment for ${invoice.number}`} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || splitsTotal(splits) <= 0}>
            Pay {splitsTotal(splits) > 0 ? rs(splitsTotal(splits)) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelPurchaseDialog({ open, onOpenChange, invoice, blocked }: { open: boolean; onOpenChange: (o: boolean) => void; invoice: PurchaseInvoice; blocked: number }) {
  const { cancelPurchase } = useShowroom();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await cancelPurchase(invoice.id, reason);
      toast.success(`${invoice.number} cancelled`);
      setReason('');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel {invoice.number}?</DialogTitle>
          <DialogDescription>
            For an invoice entered by mistake. Its scooters are removed from stock (their numbers can be entered again), part quantities go back and
            it stops counting in the supplier balance. Only possible while every scooter from it is still in stock. To send goods back to the
            supplier, use a purchase return instead. Payments already made stay on the supplier's ledger.
          </DialogDescription>
        </DialogHeader>
        {blocked > 0 ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {blocked} scooter(s) from this invoice are booked, sold or returned, so it cannot be cancelled.
          </p>
        ) : (
          <Field label="Reason" required>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice" />
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep invoice
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy || blocked > 0 || !reason.trim()}>
            Cancel invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
