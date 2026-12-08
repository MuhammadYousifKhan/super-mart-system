import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, MessageCircle, Pencil, RotateCcw, ShoppingCart, Trash2, Undo2, UserRound } from 'lucide-react';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { CustomerFormDialog } from '@/components/showroom/CustomerPicker';
import { EmptyState, InstallmentBadge, Page, SaleStatusBadge, StatTile } from '@/components/showroom/common';
import { ReceivePaymentDialog, ReversePaymentDialog } from '@/components/showroom/PaymentDialogs';
import { ReceiptPrintButton } from '@/components/showroom/printing';
import { LedgerStatement, MoneyDialog } from '@/components/showroom/parties/partyShared';
import { PAYMENT_KIND_LABEL, methodsText } from '@/components/showroom/parties/partyUtils';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_MODE_LABEL, customerCredit, revenueDate } from '@/lib/showroom/derive';
import { cmpText, fmtDate, fmtDateTime, rs } from '@/lib/showroom/format';
import { openWhatsApp } from '@/lib/showroom/messaging';
import { cn } from '@/lib/utils';
import type { Payment } from '@/types/showroom';

export default function CustomerDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, derived, settings, refundCustomer, deleteCustomer, logMessage } = useShowroom();
  const { can } = useAuth();
  const customer = derived.customerById.get(id);

  const [receiving, setReceiving] = useState<{ saleId?: string } | null>(null);
  const [refunding, setRefunding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reversing, setReversing] = useState<Payment | null>(null);

  // This customer's own sales and receipts, straight from the indexes (not a search of every sale and receipt).
  const sales = useMemo(() => (derived.salesByCustomer.get(id) || []).slice().sort((a, b) => cmpText(b.date, a.date)), [derived, id]);
  const payments = useMemo(
    () => (derived.paymentsByParty.get(id) || []).filter((p) => p.partyType === 'customer').sort((a, b) => cmpText(b.date, a.date)),
    [derived, id]
  );
  const plans = sales.filter((s) => s.plan && s.status !== 'cancelled');
  const messages = useMemo(
    () => data.messages.filter((m) => !m.isDeleted && m.customerId === id).sort((a, b) => cmpText(b.createdAt, a.createdAt)),
    [data.messages, id]
  );

  if (!customer) {
    return (
      <Page>
        <EmptyState title="Customer not found" action={<Button onClick={() => navigate('/customers')}>Back to customers</Button>} />
      </Page>
    );
  }

  const balance = derived.customerBalance.get(id) || 0;
  const credit = customerCredit(derived, id);
  const overdue = [...derived.openInstallments.values()].filter((i) => i.customerId === id && derived.instFin.get(i.id)?.state === 'overdue');
  const overdueAmount = overdue.reduce((t, i) => t + (derived.instFin.get(i.id)?.remaining || 0), 0);

  const scooterOf = (saleId: string) => {
    const s = derived.saleById.get(saleId);
    const line = s?.lines.find((l) => l.kind === 'unit');
    if (!line) return s?.lines.map((l) => l.description).slice(0, 2).join(', ') || '-';
    const u = line.unitId ? derived.unitById.get(line.unitId) : undefined;
    return `${line.description}${u ? ` · ${u.chassisNo}` : ''}`;
  };

  const appliedText = (p: Payment) =>
    (p.allocations || [])
      .map((a) => {
        const s = derived.saleById.get(a.saleId);
        const inst = a.installmentId ? derived.installmentById.get(a.installmentId) : undefined;
        return `${s?.number || ''}${inst ? ` #${inst.seq}` : ''}`;
      })
      .filter(Boolean)
      .join(', ');

  const whatsapp = () => {
    const text =
      balance > 0.5
        ? `Assalam-o-Alaikum ${customer.name}, your balance with ${settings.storeName} is ${rs(balance)}. Thank you.`
        : `Assalam-o-Alaikum ${customer.name}, `;
    if (!openWhatsApp(customer.phone, text)) {
      toast.error('This customer has no phone number.');
      return;
    }
    void logMessage({ channel: 'whatsapp', recipient: customer.phone, customerId: id, text, status: 'opened', relatedType: 'customer', relatedId: id });
  };

  const doDelete = async () => {
    try {
      await deleteCustomer(id);
      toast.success('Customer deleted');
      navigate('/customers');
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Page>
      <div className="mb-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/customers')}>
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Customers
        </Button>
      </div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UserRound className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">
              {customer.name}
              {customer.isActive === false && <Badge variant="outline" className="ml-2 align-middle">Inactive</Badge>}
            </h1>
            <p className="text-sm text-muted-foreground">
              {[customer.fatherName && `s/o ${customer.fatherName}`, customer.phone, customer.cnic].filter(Boolean).join(' · ') || 'No contact details'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can.receivePayments && (
            <Button onClick={() => setReceiving({})}>
              <Banknote className="mr-1.5 h-4 w-4" /> Receive payment
            </Button>
          )}
          {can.sell && (
            <Button variant="outline" asChild>
              <Link to={`/sale?customer=${id}`}>
                <ShoppingCart className="mr-1.5 h-4 w-4" /> New sale
              </Link>
            </Button>
          )}
          {can.refund && credit > 0.5 && (
            <Button variant="outline" onClick={() => setRefunding(true)}>
              <Undo2 className="mr-1.5 h-4 w-4" /> Refund credit
            </Button>
          )}
          <Button variant="outline" onClick={whatsapp} disabled={!customer.phone}>
            <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
          </Button>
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
        <StatTile label="Balance due" value={rs(Math.max(0, balance))} tone={balance > 0.5 ? 'bad' : undefined} />
        <StatTile
          label="Customer credit"
          value={rs(credit)}
          tone={credit > 0.5 ? 'good' : undefined}
          hint={
            (derived.bookingAdvance.get(id) || 0) > 0
              ? `Plus ${rs(derived.bookingAdvance.get(id) || 0)} advance held for open booking(s)`
              : 'Overpayment or refund due, used on the next sale'
          }
        />
        <StatTile label="Overdue installments" value={overdue.length} tone={overdue.length ? 'bad' : undefined} hint={overdue.length ? rs(overdueAmount) : undefined} />
        <StatTile label="Sales / bookings" value={sales.length} />
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
          <TabsTrigger value="receipts">Receipts ({payments.length})</TabsTrigger>
          <TabsTrigger value="installments">Installments ({plans.length})</TabsTrigger>
          <TabsTrigger value="messages">Messages ({messages.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <Info label="Name" value={customer.name} />
                <Info label="Father name" value={customer.fatherName} />
                <Info label="Phone" value={customer.phone} />
                <Info label="CNIC" value={customer.cnic} mono />
                <Info label="Address" value={customer.address} />
                <Info label="Opening balance" value={customer.openingBalance ? rs(customer.openingBalance) : undefined} />
                <Info label="Branch" value={customer.branchId ? derived.branchById.get(customer.branchId)?.name : undefined} />
                <Info label="Notes" value={customer.notes} />
                <Info label="Added" value={fmtDate(customer.createdAt)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">CNIC photos and documents</CardTitle>
              </CardHeader>
              <CardContent>
                <AttachmentsPanel ownerType="customer" ownerId={id} kinds={['cnic_front', 'cnic_back', 'document']} />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Purchase history</CardTitle>
            </CardHeader>
            <CardContent>
              {sales.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No sales yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Sale</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Scooter / items</TableHead>
                        <TableHead>Mode</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">Balance</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sales.map((s) => {
                        const fin = derived.saleFin.get(s.id);
                        return (
                          <TableRow key={s.id} className="cursor-pointer" onClick={() => navigate(`/sales/${s.id}`)}>
                            <TableCell className="font-mono text-xs">{s.number}</TableCell>
                            <TableCell className="whitespace-nowrap">{fmtDate(revenueDate(s))}</TableCell>
                            <TableCell className="max-w-[280px] truncate">{scooterOf(s.id)}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{PAYMENT_MODE_LABEL[s.paymentMode]}</TableCell>
                            <TableCell className="text-right tabular-nums">{rs(s.total)}</TableCell>
                            <TableCell className={cn('text-right tabular-nums', (fin?.balance || 0) > 0.5 && 'text-destructive')}>{rs(fin?.balance || 0)}</TableCell>
                            <TableCell>{fin && <SaleStatusBadge status={fin.status} />}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ledger">
          <Card>
            <CardContent className="pt-6">
              <LedgerStatement book="customer" ownerId={id} partyName={customer.name} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receipts">
          {payments.length === 0 ? (
            <EmptyState title="No receipts yet" />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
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
                    const canReverse = can.reversePayment && !p.reversalOfId && !reversed && p.kind !== 'trade_in';
                    return (
                      <TableRow key={p.id} className={cn(reversed && 'text-muted-foreground line-through', p.reversalOfId && 'text-destructive')}>
                        <TableCell className="whitespace-nowrap font-mono text-xs">{p.receiptNo}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDateTime(p.date)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {p.reversalOfId ? `Reversal of ${original?.receiptNo || ''}` : PAYMENT_KIND_LABEL[p.kind]}
                          {reversed && (
                            <Badge variant="outline" className="ml-1 no-underline">
                              Reversed
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{methodsText(p)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {p.direction === 'out' ? '- ' : ''}
                          {rs(p.amount)}
                        </TableCell>
                        <TableCell className="text-xs">{appliedText(p) || '-'}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{p.userName}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <ReceiptPrintButton payment={p} size="icon" />
                          {canReverse && (
                            <Button variant="ghost" size="icon" title="Reverse receipt" onClick={() => setReversing(p)}>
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

        <TabsContent value="installments" className="space-y-4">
          {plans.length === 0 && <EmptyState title="No installment plans" />}
          {plans.map((s) => {
            const fin = derived.saleFin.get(s.id);
            const insts = derived.installmentsBySale.get(s.id) || [];
            return (
              <Card key={s.id}>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0 pb-2">
                  <div>
                    <CardTitle className="text-base">
                      <Link to={`/sales/${s.id}`} className="hover:underline">
                        {s.number}
                      </Link>{' '}
                      · {scooterOf(s.id)}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Down payment {rs(s.plan!.downPayment)} · {s.plan!.count} × {rs(s.plan!.installmentAmount)} {s.plan!.frequency}
                      {s.plan!.markupPct ? ` · markup ${s.plan!.markupPct}%` : ''} · balance {rs(fin?.balance || 0)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {fin && <SaleStatusBadge status={fin.status} />}
                    {can.receivePayments && (fin?.balance || 0) > 0.5 && (
                      <Button size="sm" onClick={() => setReceiving({ saleId: s.id })}>
                        Collect
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="overflow-x-auto">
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
                      {insts.map((i) => {
                        const f = derived.instFin.get(i.id);
                        return (
                          <TableRow key={i.id}>
                            <TableCell>{i.seq}</TableCell>
                            <TableCell className="whitespace-nowrap">{fmtDate(i.dueDate)}</TableCell>
                            <TableCell className="text-right tabular-nums">{rs(i.amount)}</TableCell>
                            <TableCell className="text-right tabular-nums">{i.lateFee ? rs(i.lateFee) : '-'}</TableCell>
                            <TableCell className="text-right tabular-nums">{rs(f?.paid || 0)}</TableCell>
                            <TableCell className="text-right tabular-nums">{rs(f?.remaining || 0)}</TableCell>
                            <TableCell>{f && <InstallmentBadge state={f.state} partial={f.isPartial} />}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="messages">
          {messages.length === 0 ? (
            <EmptyState title="No messages" text="WhatsApp and SMS reminders sent to this customer are listed here." />
          ) : (
            <div className="space-y-2">
              {messages.map((m) => (
                <Card key={m.id}>
                  <CardContent className="p-3 text-sm">
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline">{m.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}</Badge>
                      <Badge variant="outline">{m.status}</Badge>
                      <span>{fmtDateTime(m.createdAt)}</span>
                      <span>· {m.recipient}</span>
                      <span>· {m.userName}</span>
                    </div>
                    <p className="whitespace-pre-line">{m.text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {receiving && (
        <ReceivePaymentDialog open={!!receiving} onOpenChange={(o) => !o && setReceiving(null)} customerId={id} saleId={receiving.saleId} />
      )}
      <MoneyDialog
        open={refunding}
        onOpenChange={setRefunding}
        title="Refund customer credit"
        description={`${customer.name} has ${rs(credit)} credit. Money paid back is recorded as a payment voucher.`}
        target={credit}
        maxAmount={credit}
        submitLabel="Refund"
        onSubmit={async ({ splits, note }) => {
          const p = await refundCustomer({ customerId: id, splits, note });
          toast.success(`Refund ${p.receiptNo} saved`);
        }}
      />
      <CustomerFormDialog open={editing} onOpenChange={setEditing} customer={customer} />
      <ReversePaymentDialog payment={reversing} onOpenChange={(o) => !o && setReversing(null)} />
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {customer.name}?</AlertDialogTitle>
            <AlertDialogDescription>Only a customer with no sales and no balance can be deleted. Otherwise mark them inactive from Edit.</AlertDialogDescription>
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

function Info({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('font-medium', mono && 'font-mono')}>{value}</span>
    </div>
  );
}
