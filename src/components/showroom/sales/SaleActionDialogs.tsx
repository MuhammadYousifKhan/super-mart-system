import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Field, NumberInput } from '@/components/showroom/common';
import { PaymentSplitsEditor, defaultSplit, splitsTotal } from '@/components/showroom/PaymentSplitsEditor';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { usePrintCtx } from '@/components/showroom/printing';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_MODE_LABEL } from '@/lib/showroom/derive';
import { round2, rs, todayStr } from '@/lib/showroom/format';
import { printSaleDoc } from '@/lib/showroom/print';
import { cn } from '@/lib/utils';
import type { PaymentSplit, Sale } from '@/types/showroom';
import { PlanEditor } from './PlanEditor';
import { defaultPlanState, downPaymentOf, planPreviewOf, toPlanInput, type PlanState } from './planState';
import { ScooterCard } from './ScooterCard';

type DeliverMode = 'full' | 'partial' | 'installment';

/** Hand over a booked scooter: the booking becomes a sale (full, partial or installments). */
export function DeliverBookingDialog({ sale, open, onOpenChange }: { sale: Sale; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { derived, settings, accounts, deliverBooking, fresh } = useShowroom();
  const { ctx } = usePrintCtx();
  const fin = derived.saleFin.get(sale.id);
  const unitLine = sale.lines.find((l) => l.kind === 'unit');
  const bookedUnit = unitLine?.unitId ? derived.unitById.get(unitLine.unitId) : undefined;
  const modelId = unitLine?.modelId || sale.bookingModelId;
  const model = modelId ? derived.modelById.get(modelId) : undefined;

  const [pickedUnitId, setPickedUnitId] = useState('');
  const [mode, setMode] = useState<DeliverMode>('full');
  const [plan, setPlan] = useState<PlanState>(() => defaultPlanState(settings));
  const [promisedDate, setPromisedDate] = useState('');
  const [regOn, setRegOn] = useState(false);
  const [regFee, setRegFee] = useState(settings.registrationFee || 0);
  const [plateCharge, setPlateCharge] = useState(settings.plateCharge || 0);
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPickedUnitId('');
    setMode('full');
    setPlan(defaultPlanState(settings));
    setPromisedDate('');
    setRegOn(false);
    setRegFee(settings.registrationFee || 0);
    setPlateCharge(settings.plateCharge || 0);
    setSplits([defaultSplit(accounts, 0)]);
    setTouched(false);
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const unit = pickedUnitId ? derived.unitById.get(pickedUnitId) : bookedUnit;
  const paid = fin?.paid || 0;
  const regAdd = regOn && !sale.registrationId ? round2((regFee || 0) + (plateCharge || 0)) : 0;
  const base = round2(sale.total + regAdd);
  const planPrice = round2(base - paid);
  const preview = mode === 'installment' ? planPreviewOf(plan, planPrice) : null;
  const total = round2(base + (preview?.markupAmount || 0));
  const due = round2(total - paid);
  const target = mode === 'full' ? Math.max(0, due) : mode === 'installment' ? downPaymentOf(plan, planPrice) : undefined;
  const paidNow = splitsTotal(splits);

  useEffect(() => {
    if (touched || !open) return;
    setSplits((s) => [{ ...(s[0] || defaultSplit(accounts, 0)), amount: target ?? 0 }]);
  }, [target, touched, open, accounts]);

  const submit = async () => {
    if (!unit) {
      toast.error('Scan the scooter to deliver.');
      return;
    }
    setBusy(true);
    try {
      const r = await deliverBooking(sale.id, {
        unitId: unit.id,
        paymentMode: mode,
        plan: mode === 'installment' ? toPlanInput(plan, planPrice) : undefined,
        promisedDate: mode === 'partial' ? promisedDate || undefined : undefined,
        payment: { splits },
        registration: regOn && !sale.registrationId ? { registrationFee: regFee, plateCharge } : undefined,
      });
      toast.success(`${sale.number} delivered`, {
        action: {
          label: 'Print invoice',
          onClick: () => {
            const f = fresh();
            printSaleDoc({ ...ctx, ...f }, f.derived.saleById.get(r.sale.id) || r.sale, 'invoice');
          },
        },
      });
      const f = fresh();
      printSaleDoc({ ...ctx, ...f }, f.derived.saleById.get(r.sale.id) || r.sale, 'delivery');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Deliver booking {sale.number}</DialogTitle>
          <DialogDescription>
            Advance paid {rs(paid)} · Price {rs(sale.total)}. The booking becomes a sale and the delivery note prints.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">Scooter</p>
            {unit ? (
              <div className="space-y-2">
                <ScooterCard unit={unit} showStatus={false} link={false} />
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setPickedUnitId('pick')}>
                  {bookedUnit && !pickedUnitId ? 'Deliver a different scooter of this model' : 'Choose another scooter'}
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <UnitScanInput
                  statuses={['in_stock']}
                  modelId={modelId}
                  onSelect={(u) => setPickedUnitId(u.id)}
                  autoFocus
                  placeholder={`Scan a ${model ? `${model.brand} ${model.name}` : 'scooter'} in stock`}
                />
                {sale.bookingColor && <p className="text-xs text-muted-foreground">Booked colour: {sale.bookingColor}</p>}
                {bookedUnit && (
                  <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setPickedUnitId('')}>
                    Keep the booked scooter ({bookedUnit.chassisNo})
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
            {(['full', 'partial', 'installment'] as DeliverMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setTouched(false);
                }}
                className={cn('rounded-md px-2 py-1.5 text-sm font-medium', mode === m ? 'bg-background shadow' : 'text-muted-foreground')}
              >
                {PAYMENT_MODE_LABEL[m].replace(' plan', '')}
              </button>
            ))}
          </div>

          {!sale.registrationId && (
            <div className="space-y-2 rounded-lg border p-3">
              <label className="flex items-center justify-between text-sm font-medium">
                Add registration and number plate
                <Switch checked={regOn} onCheckedChange={setRegOn} />
              </label>
              {regOn && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Registration fee">
                    <NumberInput value={regFee} onChange={setRegFee} min={0} />
                  </Field>
                  <Field label="Number plate">
                    <NumberInput value={plateCharge} onChange={setPlateCharge} min={0} />
                  </Field>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1 rounded-lg border p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Price</span>
              <span className="tabular-nums">{rs(base)}</span>
            </div>
            {preview && preview.markupAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Markup</span>
                <span className="tabular-nums">{rs(preview.markupAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Already paid (advance, trade-in, credit)</span>
              <span className="tabular-nums">- {rs(paid)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Due</span>
              <span className="tabular-nums">{rs(Math.max(0, due))}</span>
            </div>
          </div>

          {mode === 'installment' && <PlanEditor value={plan} onChange={setPlan} price={planPrice} />}
          {mode === 'partial' && (
            <Field label="Promised date for the rest">
              <Input type="date" value={promisedDate} min={todayStr()} onChange={(e) => setPromisedDate(e.target.value)} />
            </Field>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">{mode === 'installment' ? 'Down payment received' : 'Payment received on delivery'}</p>
            <PaymentSplitsEditor
              value={splits}
              onChange={(v) => {
                setSplits(v);
                setTouched(true);
              }}
              target={target}
              compact
            />
            {mode === 'partial' && <p className="text-xs text-muted-foreground">Balance after delivery: {rs(Math.max(0, due - paidNow))}</p>}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !unit}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Deliver scooter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cancel a booking: the scooter goes back in stock; the advance is refunded, kept, or left as credit. */
export function CancelBookingDialog({ sale, open, onOpenChange }: { sale: Sale; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { derived, accounts, cancelBooking } = useShowroom();
  const paid = derived.saleFin.get(sale.id)?.paid || 0;
  const [forfeit, setForfeit] = useState(0);
  const [reason, setReason] = useState('');
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForfeit(0);
    setReason('');
    setSplits([defaultSplit(accounts, paid)]);
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const maxRefund = Math.max(0, round2(paid - forfeit));
  useEffect(() => {
    if (touched || !open) return;
    setSplits((s) => [{ ...(s[0] || defaultSplit(accounts, 0)), amount: maxRefund }]);
  }, [maxRefund, touched, open, accounts]);
  const refund = splitsTotal(splits);

  const submit = async () => {
    setBusy(true);
    try {
      await cancelBooking(sale.id, { forfeit, reason, refund: { splits } });
      toast.success(`Booking ${sale.number} cancelled`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Cancel booking {sale.number}</DialogTitle>
          <DialogDescription>
            The booked scooter goes back in stock. Advance received: {rs(paid)}. Refund it now, keep part of it, or leave it as customer credit.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Amount the showroom keeps">
            <NumberInput value={forfeit || ''} onChange={(n) => setForfeit(Math.max(0, Math.min(paid, n)))} min={0} placeholder="0" />
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-medium">Refund now (up to {rs(maxRefund)})</p>
            <PaymentSplitsEditor
              value={splits}
              onChange={(v) => {
                setSplits(v);
                setTouched(true);
              }}
              target={maxRefund}
              compact
            />
            {refund < maxRefund && <p className="text-xs text-muted-foreground">{rs(round2(maxRefund - refund))} stays as customer credit.</p>}
          </div>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep booking
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy}>
            Cancel booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Sale return: scooter back in stock; paid money refunded or kept as credit, minus a deduction. */
export function ReturnSaleDialog({ sale, open, onOpenChange }: { sale: Sale; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { derived, accounts, returnSale } = useShowroom();
  const fin = derived.saleFin.get(sale.id);
  const paid = fin?.paid || 0;
  const [deduction, setDeduction] = useState(0);
  const [reason, setReason] = useState('');
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  // Same rule as the returnSale action: what the customer has left after the return.
  const balanceAfter = round2((derived.customerBalance.get(sale.customerId) || 0) - sale.total - (fin?.lateFees || 0) + deduction);
  const maxRefund = balanceAfter < 0 ? round2(-balanceAfter) : 0;

  useEffect(() => {
    if (!open) return;
    setDeduction(0);
    setReason('');
    setSplits([defaultSplit(accounts, 0)]);
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (touched || !open) return;
    setSplits((s) => [{ ...(s[0] || defaultSplit(accounts, 0)), amount: maxRefund }]);
  }, [maxRefund, touched, open, accounts]);
  const refund = splitsTotal(splits);

  const submit = async () => {
    setBusy(true);
    try {
      await returnSale(sale.id, { deduction, reason, refund: { splits } });
      toast.success(`Sale ${sale.number} returned`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Return sale {sale.number}</DialogTitle>
          <DialogDescription>
            The scooter and parts go back in stock and the sale is closed. The customer has paid {rs(paid)} on this sale (including any trade-in and credit). It is
            refunded now or kept as customer credit, minus any deduction.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Deduction kept by the showroom">
            <NumberInput value={deduction || ''} onChange={(n) => setDeduction(Math.max(0, Math.min(paid, n)))} min={0} placeholder="0" />
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-medium">Refund now (up to {rs(maxRefund)})</p>
            <PaymentSplitsEditor
              value={splits}
              onChange={(v) => {
                setSplits(v);
                setTouched(true);
              }}
              target={maxRefund}
              compact
            />
            {refund < maxRefund && <p className="text-xs text-muted-foreground">{rs(round2(maxRefund - refund))} stays as customer credit.</p>}
            {maxRefund <= 0 && <p className="text-xs text-muted-foreground">Nothing to refund: the customer's other dues use up what was paid.</p>}
          </div>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy}>
            Return sale
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
