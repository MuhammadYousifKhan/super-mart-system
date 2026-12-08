import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, PackagePlus, Pencil, RotateCcw, Trash2, Truck, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, Field, Page, StatTile } from '@/components/showroom/common';
import { ReversePaymentDialog } from '@/components/showroom/PaymentDialogs';
import { ReceiptPrintButton } from '@/components/showroom/printing';
import { LedgerStatement, MoneyDialog, SupplierFormDialog } from '@/components/showroom/parties/partyShared';
import { PAYMENT_KIND_LABEL, daysSince, methodsText, supplierInvoiceDues } from '@/components/showroom/parties/partyUtils';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { cmpText, fmtDate, fmtDateTime, rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { Payment } from '@/types/showroom';

const NO_INVOICE = '__none__';

export default function SupplierDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, derived, paySupplier, receiveSupplierRefund, deleteSupplier } = useShowroom();
  const { can } = useAuth();
  const supplier = derived.supplierById.get(id);

  const [paying, setPaying] = useState(false);
  const [payInvoice, setPayInvoice] = useState(NO_INVOICE);
  const [refunding, setRefunding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reversing, setReversing] = useState<Payment | null>(null);

  const dues = useMemo(() => supplierInvoiceDues(id, data, derived), [id, data, derived]);
  const invoices = useMemo(
    () => data.purchase_invoices.filter((p) => !p.isDeleted && p.supplierId === id).sort((a, b) => b.date.localeCompare(a.date)),
    [data.purchase_invoices, id]
  );
  const returns = useMemo(
    () => data.purchase_returns.filter((r) => !r.isDeleted && r.supplierId === id).sort((a, b) => b.date.localeCompare(a.date)),
    [data.purchase_returns, id]
  );
  const payments = useMemo(
    () => (derived.paymentsByParty.get(id) || []).filter((p) => p.partyType === 'supplier').sort((a, b) => cmpText(b.date, a.date)),
    [derived, id]
  );

  if (!supplier) {
    return (
      <Page>
        <EmptyState title="Supplier not found" action={<Button onClick={() => navigate('/suppliers')}>Back to suppliers</Button>} />
      </Page>
    );
  }

  const balance = derived.supplierBalance.get(id) || 0;
  const unpaid = dues.filter((d) => d.remaining > 0.5);
  const dueById = new Map(dues.map((d) => [d.id, d]));
  const totalPurchased = invoices.filter((i) => i.status === 'posted').reduce((t, i) => t + i.total, 0);
  const totalPaid = payments
    .filter((p) => p.kind === 'supplier_payment' && !p.reversalOfId && !derived.reversedIds.has(p.id))
    .reduce((t, p) => t + p.amount, 0);

  const doDelete = async () => {
    try {
      await deleteSupplier(id);
      toast.success('Supplier deleted');
      navigate('/suppliers');
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Page>
      <div className="mb-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/suppliers')}>
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Suppliers
        </Button>
      </div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Truck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">
              {supplier.name}
              {supplier.isActive === false && <Badge variant="outline" className="ml-2 align-middle">Inactive</Badge>}
            </h1>
            <p className="text-sm text-muted-foreground">
              {[supplier.company, supplier.phone, supplier.ntn && `NTN ${supplier.ntn}`, supplier.address].filter(Boolean).join(' · ') || 'No contact details'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setPayInvoice(unpaid.find((u) => u.id !== 'opening')?.id || NO_INVOICE);
              setPaying(true);
            }}
          >
            <Banknote className="mr-1.5 h-4 w-4" /> Pay supplier
          </Button>
          <Button variant="outline" asChild>
            <Link to={`/purchases/new?supplier=${id}`}>
              <PackagePlus className="mr-1.5 h-4 w-4" /> New stock-in
            </Link>
          </Button>
          {balance < -0.5 && (
            <Button variant="outline" onClick={() => setRefunding(true)}>
              <Undo2 className="mr-1.5 h-4 w-4" /> Refund from supplier
            </Button>
          )}
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="mr-1.5 h-4 w-4" /> Edit
          </Button>
          {can.deleteMasterData && (
            <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label={balance >= 0 ? 'We owe' : 'Supplier owes us'}
          value={rs(Math.abs(balance))}
          tone={balance > 0.5 ? 'bad' : balance < -0.5 ? 'good' : undefined}
        />
        <StatTile label="Unpaid invoices" value={unpaid.length} hint={unpaid[0] ? `Oldest ${daysSince(unpaid[0].date)} days` : undefined} />
        <StatTile label="Total purchased" value={rs(totalPurchased)} />
        <StatTile label="Total paid" value={rs(totalPaid)} />
      </div>

      <Tabs defaultValue="ledger">
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
          <TabsTrigger value="invoices">Invoices ({invoices.length})</TabsTrigger>
          <TabsTrigger value="returns">Returns ({returns.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="ledger">
          <Card>
            <CardContent className="pt-6">
              <LedgerStatement book="supplier" ownerId={id} partyName={supplier.name} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices">
          {invoices.length === 0 && !dueById.has('opening') ? (
            <EmptyState title="No purchase invoices yet" />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Supplier inv.</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid (oldest first)</TableHead>
                    <TableHead className="text-right">Still owed</TableHead>
                    <TableHead className="text-right">Age</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dueById.has('opening') && (
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={4} className="font-medium">
                        Opening balance
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{rs(dueById.get('opening')!.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{rs(dueById.get('opening')!.paid)}</TableCell>
                      <TableCell className="text-right tabular-nums">{rs(dueById.get('opening')!.remaining)}</TableCell>
                      <TableCell />
                    </TableRow>
                  )}
                  {invoices.map((inv) => {
                    const due = dueById.get(inv.id);
                    const scooters = inv.lines.filter((l) => l.kind === 'model').reduce((t, l) => t + l.qty, 0);
                    const parts = inv.lines.filter((l) => l.kind === 'part').reduce((t, l) => t + l.qty, 0);
                    return (
                      <TableRow key={inv.id} className={cn('cursor-pointer', inv.status === 'cancelled' && 'text-muted-foreground line-through')} onClick={() => navigate(`/purchases/${inv.id}`)}>
                        <TableCell className="font-mono text-xs">{inv.number}</TableCell>
                        <TableCell className="text-xs">{inv.supplierInvoiceNo || '-'}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDate(inv.date)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {[scooters && `${scooters} scooter${scooters > 1 ? 's' : ''}`, parts && `${parts} parts`].filter(Boolean).join(', ') || '-'}
                          {inv.status === 'cancelled' && ' (cancelled)'}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{rs(inv.total)}</TableCell>
                        <TableCell className="text-right tabular-nums">{due ? rs(due.paid) : '-'}</TableCell>
                        <TableCell className={cn('text-right font-medium tabular-nums', (due?.remaining || 0) > 0.5 && 'text-destructive')}>
                          {due ? (due.remaining > 0.5 ? rs(due.remaining) : 'Paid') : '-'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right text-xs">
                          {due && due.remaining > 0.5 ? `${daysSince(inv.date)} days` : ''}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="returns">
          {returns.length === 0 ? (
            <EmptyState title="No purchase returns" text="Scooters sent back to this supplier (from Purchases) are listed here." />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Return</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Scooters / parts</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {returns.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.number}</TableCell>
                      <TableCell className="whitespace-nowrap">{fmtDate(r.date)}</TableCell>
                      <TableCell className="text-xs">
                        {r.unitIds.map((uid) => {
                          const u = derived.unitById.get(uid) || data.units.find((x) => x.id === uid);
                          return u ? (
                            <Link key={uid} to={`/stock/units/${uid}`} className="mr-2 font-mono hover:underline">
                              {u.chassisNo}
                            </Link>
                          ) : null;
                        })}
                        {r.partLines.map((pl) => (
                          <span key={pl.partId} className="mr-2">
                            {derived.partById.get(pl.partId)?.name || 'Part'} × {pl.qty}
                          </span>
                        ))}
                      </TableCell>
                      <TableCell className="text-xs">{r.reason || '-'}</TableCell>
                      <TableCell className="text-right tabular-nums">{rs(r.amount)}</TableCell>
                      <TableCell className="text-xs">{r.userName}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="payments">
          {payments.length === 0 ? (
            <EmptyState title="No payments yet" />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Voucher</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => {
                    const reversed = derived.reversedIds.has(p.id);
                    const original = p.reversalOfId ? derived.paymentById.get(p.reversalOfId) : undefined;
                    const inv = p.purchaseInvoiceId ? derived.purchaseById.get(p.purchaseInvoiceId) : undefined;
                    return (
                      <TableRow key={p.id} className={cn(reversed && 'text-muted-foreground line-through', p.reversalOfId && 'text-destructive')}>
                        <TableCell className="font-mono text-xs">{p.receiptNo}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDateTime(p.date)}</TableCell>
                        <TableCell className="text-xs">
                          {p.reversalOfId ? `Reversal of ${original?.receiptNo || ''}` : PAYMENT_KIND_LABEL[p.kind]}
                          {reversed && (
                            <Badge variant="outline" className="ml-1">
                              Reversed
                            </Badge>
                          )}
                          {p.note && <div className="text-muted-foreground">{p.note}</div>}
                        </TableCell>
                        <TableCell className="text-xs">{methodsText(p)}</TableCell>
                        <TableCell className="font-mono text-xs">{inv?.number || '-'}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{rs(p.amount)}</TableCell>
                        <TableCell className="text-xs">{p.userName}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <ReceiptPrintButton payment={p} size="icon" />
                          {can.reversePayment && !p.reversalOfId && !reversed && (
                            <Button variant="ghost" size="icon" title="Reverse" onClick={() => setReversing(p)}>
                              <RotateCcw className="h-4 w-4" />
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
        </TabsContent>
      </Tabs>

      <MoneyDialog
        open={paying}
        onOpenChange={setPaying}
        title={`Pay ${supplier.name}`}
        description={balance > 0 ? `We owe ${rs(balance)}.` : 'Nothing is owed right now; this becomes an advance to the supplier.'}
        target={payInvoice !== NO_INVOICE ? dueById.get(payInvoice)?.remaining : Math.max(0, balance)}
        withDate
        submitLabel="Pay"
        extra={
          <Field label="For invoice (optional)">
            <Select value={payInvoice} onValueChange={setPayInvoice}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_INVOICE}>No specific invoice</SelectItem>
                {unpaid
                  .filter((u) => u.id !== 'opening')
                  .map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.number} · {fmtDate(u.date)} · owed {rs(u.remaining)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
        }
        onSubmit={async ({ splits, note, date }) => {
          const p = await paySupplier({
            supplierId: id,
            splits,
            note,
            date,
            purchaseInvoiceId: payInvoice !== NO_INVOICE ? payInvoice : undefined,
          });
          toast.success(`Payment ${p.receiptNo} saved`);
        }}
      />
      <MoneyDialog
        open={refunding}
        onOpenChange={setRefunding}
        title={`Refund from ${supplier.name}`}
        description={`The supplier owes us ${rs(-balance)} (after returns or overpayment).`}
        target={Math.max(0, -balance)}
        submitLabel="Record refund"
        onSubmit={async ({ splits, note }) => {
          const p = await receiveSupplierRefund({ supplierId: id, splits, note });
          toast.success(`Refund ${p.receiptNo} saved`);
        }}
      />
      <SupplierFormDialog open={editing} onOpenChange={setEditing} supplier={supplier} />
      <ReversePaymentDialog payment={reversing} onOpenChange={(o) => !o && setReversing(null)} />
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {supplier.name}?</AlertDialogTitle>
            <AlertDialogDescription>Only a supplier with no invoices and no balance can be deleted. Otherwise mark them inactive from Edit.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doDelete()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
