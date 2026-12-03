import { useMemo, useState } from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { customerCredit } from '@/lib/showroom/derive';
import { allocateReceipt } from '@/lib/showroom/installments';
import { fmtDate, rs, todayStr } from '@/lib/showroom/format';
import { fillTemplate, openWhatsApp } from '@/lib/showroom/messaging';
import { printReceipt } from '@/lib/showroom/print';
import type { Payment, PaymentSplit } from '@/types/showroom';
import { Field } from './common';
import { PaymentSplitsEditor, defaultSplit, splitsTotal } from './PaymentSplitsEditor';
import { usePrintCtx } from './printing';

/** Sends (opens) a WhatsApp message for a receipt and logs it. */
export function useReceiptWhatsApp() {
  const { derived, settings, logMessage } = useShowroom();
  return (p: Payment) => {
    const c = derived.customerById.get(p.partyId);
    if (!c?.phone) {
      toast.error('This customer has no phone number.');
      return;
    }
    const bal = derived.customerBalance.get(c.id) || 0;
    const text = fillTemplate(settings.messaging.receiptTemplate, {
      name: c.name,
      amount: rs(p.amount),
      receipt: p.receiptNo,
      balance: rs(Math.max(0, bal)),
      store: settings.storeName,
    });
    openWhatsApp(c.phone, text);
    void logMessage({ channel: 'whatsapp', recipient: c.phone, customerId: c.id, text, status: 'opened', relatedType: 'payment', relatedId: p.id });
  };
}

/**
 * Receive money from a customer: for one sale (installments are paid oldest first) or as a general
 * payment applied to their open sales oldest first. Anything extra becomes customer credit.
 */
export function ReceivePaymentDialog({
  open,
  onOpenChange,
  customerId,
  saleId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customerId: string;
  saleId?: string;
  onDone?: (p: Payment) => void;
}) {
  const { data, derived, accounts, receiveCustomerPayment, fresh } = useShowroom();
  const { ctx } = usePrintCtx();
  const sendWhatsApp = useReceiptWhatsApp();
  const customer = derived.customerById.get(customerId);
  const sale = saleId ? derived.saleById.get(saleId) : undefined;
  const fin = saleId ? derived.saleFin.get(saleId) : undefined;
  const balance = derived.customerBalance.get(customerId) || 0;
  const target = sale ? fin?.balance || 0 : Math.max(0, balance);

  const nextInstallment = useMemo(() => {
    if (!saleId) return undefined;
    return (derived.installmentsBySale.get(saleId) || []).find((i) => (derived.instFin.get(i.id)?.remaining || 0) > 0.5);
  }, [saleId, derived]);

  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayStr());
  const [print, setPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Payment | null>(null);

  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      const suggested = nextInstallment ? derived.instFin.get(nextInstallment.id)?.remaining || 0 : target;
      setSplits([defaultSplit(accounts, Math.round(suggested))]);
      setNote('');
      setDate(todayStr());
      setDone(null);
    }
  }

  const amount = splitsTotal(splits);
  const preview = useMemo(
    () => (amount > 0 ? allocateReceipt({ amount, customerId, saleId, data, derived }) : { allocations: [], unallocated: 0 }),
    [amount, customerId, saleId, data, derived]
  );

  const submit = async () => {
    setBusy(true);
    try {
      const p = await receiveCustomerPayment({ customerId, saleId, splits, note, date });
      toast.success(`Receipt ${p.receiptNo} saved: ${rs(p.amount)}`);
      if (print) printReceipt({ ...ctx, ...fresh() }, p);
      setDone(p);
      onDone?.(p);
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
          <DialogTitle>{done ? `Receipt ${done.receiptNo}` : 'Receive payment'}</DialogTitle>
          <DialogDescription>
            {customer?.name}
            {sale ? ` · ${sale.number}` : ''} · {balance >= 0 ? `owes ${rs(balance)}` : `credit ${rs(-balance)}`}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 py-2 text-center">
            <p className="text-3xl font-bold tabular-nums">{rs(done.amount)}</p>
            <p className="text-sm text-muted-foreground">
              New balance: {rs(Math.max(0, derived.customerBalance.get(customerId) || 0))}
              {customerCredit(derived, customerId) > 0 && ` · credit ${rs(customerCredit(derived, customerId))}`}
            </p>
            <div className="flex justify-center gap-2">
              <Button variant="outline" onClick={() => printReceipt({ ...ctx, ...fresh() }, done)}>
                <Printer className="mr-1.5 h-4 w-4" /> Print receipt
              </Button>
              <Button variant="outline" onClick={() => sendWhatsApp(done)}>
                <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {sale && (
              <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Sale total</div>
                  <div className="font-semibold tabular-nums">{rs((fin?.total || 0) + (fin?.lateFees || 0))}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Paid</div>
                  <div className="font-semibold tabular-nums">{rs(fin?.paid || 0)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Balance</div>
                  <div className="font-semibold tabular-nums text-destructive">{rs(fin?.balance || 0)}</div>
                </div>
                {nextInstallment && (
                  <div className="col-span-3 text-xs text-muted-foreground">
                    Next: installment {nextInstallment.seq} of {rs(derived.instFin.get(nextInstallment.id)?.remaining || 0)} due {fmtDate(nextInstallment.dueDate)}
                  </div>
                )}
              </div>
            )}
            <PaymentSplitsEditor value={splits} onChange={setSplits} target={target} />
            {amount > 0 && (
              <div className="rounded-lg border p-3 text-sm">
                <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">This payment goes to</p>
                {preview.allocations.length === 0 && <p className="text-muted-foreground">Customer account (no open sale)</p>}
                {preview.allocations.map((a, i) => {
                  const s = derived.saleById.get(a.saleId);
                  const inst = a.installmentId ? data.installments.find((x) => x.id === a.installmentId) : undefined;
                  return (
                    <div key={i} className="flex justify-between">
                      <span>
                        {s?.number}
                        {inst ? ` · installment ${inst.seq} (${fmtDate(inst.dueDate)})` : ' · balance'}
                      </span>
                      <span className="tabular-nums">{rs(a.amount)}</span>
                    </div>
                  );
                })}
                {preview.unallocated > 0.5 && (
                  <div className="flex justify-between text-success">
                    <span>{balance > 0 && !sale ? 'Opening / other dues' : 'Kept as customer credit'}</span>
                    <span className="tabular-nums">{rs(preview.unallocated)}</span>
                  </div>
                )}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
              <Field label="Date">
                <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Note">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={print} onCheckedChange={(v) => setPrint(!!v)} /> Print receipt after saving
            </label>
          </div>
        )}

        <DialogFooter>
          {done ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void submit()} disabled={busy || amount <= 0}>
                Save receipt {amount > 0 ? rs(amount) : ''}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Reverse a receipt: a new reversal entry undoes it; the original stays on record. */
export function ReversePaymentDialog({ payment, onOpenChange }: { payment: Payment | null; onOpenChange: (o: boolean) => void }) {
  const { reversePayment, derived } = useShowroom();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const party = payment ? (payment.partyType === 'customer' ? derived.customerById.get(payment.partyId) : derived.supplierById.get(payment.partyId)) : undefined;

  const submit = async () => {
    if (!payment) return;
    setBusy(true);
    try {
      const rev = await reversePayment(payment.id, reason);
      toast.success(`${payment.receiptNo} reversed by ${rev.receiptNo}`);
      setReason('');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!payment} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reverse {payment?.receiptNo}</DialogTitle>
          <DialogDescription>
            Receipts are never edited or deleted: a reversal entry undoes this one. Then enter the correct receipt.
          </DialogDescription>
        </DialogHeader>
        {payment && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex justify-between">
              <span>{party?.name}</span>
              <b className="tabular-nums">{rs(payment.amount)}</b>
            </div>
            <div className="text-xs text-muted-foreground">
              {fmtDate(payment.date)} · {payment.userName}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label>Reason</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong amount typed" rows={2} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy || !reason.trim()}>
            Reverse receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
