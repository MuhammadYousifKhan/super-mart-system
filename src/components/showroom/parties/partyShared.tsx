import { useMemo, useState, type ReactNode } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { withRunningBalance, type LedgerBook, type LedgerEntry } from '@/lib/showroom/derive';
import { downloadXlsx } from '@/lib/showroom/excel';
import { fmtDate, round2, rs, todayStr } from '@/lib/showroom/format';
import { downloadCsv, printReport, type ReportColumn } from '@/lib/reportExport';
import { cn } from '@/lib/utils';
import type { PaymentSplit, Supplier } from '@/types/showroom';
import { EmptyState, Field, NumberInput } from '../common';
import { PaymentSplitsEditor, defaultSplit, splitsTotal } from '../PaymentSplitsEditor';

export type StatementRow = LedgerEntry & { balance: number; isOpening?: boolean };

/**
 * Ledger statement of one customer or supplier with a running balance. A date range shows an
 * opening-balance row for everything before it. Printable and exportable.
 */
export function LedgerStatement({ book, ownerId, partyName }: { book: Exclude<LedgerBook, 'account'>; ownerId: string; partyName: string }) {
  const { derived, settings } = useShowroom();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const rows = useMemo<StatementRow[]>(() => {
    const all = withRunningBalance(
      derived.ledger.filter((e) => e.book === book && e.ownerId === ownerId),
      book
    );
    const before = from ? all.filter((e) => e.day < from) : [];
    const inRange = all.filter((e) => (!from || e.day >= from) && (!to || e.day <= to));
    const out: StatementRow[] = [];
    if (from) {
      const opening = before.length ? before[before.length - 1].balance : 0;
      out.push({
        id: 'opening',
        date: from,
        day: from,
        book,
        ownerId,
        debit: 0,
        credit: 0,
        source: 'opening',
        sourceId: '',
        ref: '',
        description: 'Balance brought forward',
        balance: opening,
        isOpening: true,
      });
    }
    return [...out, ...inRange];
  }, [derived.ledger, book, ownerId, from, to]);

  const closing = rows.length ? rows[rows.length - 1].balance : 0;
  const totalDebit = round2(rows.reduce((t, r) => t + r.debit, 0));
  const totalCredit = round2(rows.reduce((t, r) => t + r.credit, 0));
  const isCustomer = book === 'customer';
  const balanceText = (b: number) =>
    Math.abs(b) < 0.5 ? 'Nil' : isCustomer ? (b > 0 ? `${rs(b)} due` : `${rs(-b)} credit`) : b > 0 ? `${rs(b)} payable` : `${rs(-b)} receivable`;

  const columns: ReportColumn<StatementRow>[] = [
    { header: 'Date', value: (r) => r.day, format: 'date' },
    { header: 'Ref', value: (r) => r.ref },
    { header: 'Description', value: (r) => r.description },
    { header: isCustomer ? 'Debit (owed)' : 'Debit (paid / returned)', value: (r) => r.debit || null, format: 'money' },
    { header: isCustomer ? 'Credit (paid)' : 'Credit (purchased)', value: (r) => r.credit || null, format: 'money' },
    { header: 'Balance', value: (r) => r.balance, format: 'money' },
  ];
  const period = from || to ? `${from ? fmtDate(from) : 'Start'} to ${to ? fmtDate(to) : fmtDate(todayStr())}` : 'All entries';
  const fileName = `${partyName.replace(/[^\w]+/g, '-')}-statement`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </Field>
        {(from || to) && (
          <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>
            Clear dates
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!rows.length}
            onClick={() =>
              printReport({
                title: `${isCustomer ? 'Customer' : 'Supplier'} statement: ${partyName}`,
                storeName: settings.storeName,
                subtitle: period,
                summary: [
                  ['Total debit', rs(totalDebit)],
                  ['Total credit', rs(totalCredit)],
                  ['Closing balance', balanceText(closing)],
                ],
                columns,
                rows,
                footer: ['', '', 'Totals', totalDebit, totalCredit, closing],
              })
            }
          >
            <Printer className="mr-1.5 h-4 w-4" /> Print statement
          </Button>
          <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => downloadCsv(fileName, columns, rows, ['', '', 'Totals', totalDebit, totalCredit, closing])}>
            <Download className="mr-1.5 h-4 w-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!rows.length}
            onClick={() =>
              void downloadXlsx(fileName, [
                {
                  name: 'Statement',
                  widths: [12, 12, 44, 16, 16, 16],
                  rows: [columns.map((c) => c.header), ...rows.map((r) => columns.map((c) => c.value(r) ?? null)), ['', '', 'Totals', totalDebit, totalCredit, closing]],
                },
              ])
            }
          >
            <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Excel
          </Button>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No ledger entries" text="Sales, purchases, payments and returns appear here with a running balance." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Ref</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">{isCustomer ? 'Debit (owed)' : 'Debit (paid)'}</TableHead>
                <TableHead className="text-right">{isCustomer ? 'Credit (paid)' : 'Credit (bought)'}</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className={cn(r.isOpening && 'bg-muted/40 font-medium')}>
                  <TableCell className="whitespace-nowrap">{fmtDate(r.day)}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{r.ref}</TableCell>
                  <TableCell className={cn(r.source === 'reversal' && 'text-destructive')}>{r.description}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.debit ? rs(r.debit) : ''}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.credit ? rs(r.credit) : ''}</TableCell>
                  <TableCell className={cn('text-right font-medium tabular-nums', r.balance > 0.5 ? 'text-destructive' : r.balance < -0.5 ? 'text-success' : '')}>
                    {rs(r.balance)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/60 font-bold">
                <TableCell colSpan={3}>Closing balance: {balanceText(closing)}</TableCell>
                <TableCell className="text-right tabular-nums">{rs(totalDebit)}</TableCell>
                <TableCell className="text-right tabular-nums">{rs(totalCredit)}</TableCell>
                <TableCell className="text-right tabular-nums">{rs(closing)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/**
 * A dialog that takes money splits (and optional date/note) and calls `onSubmit`. Used for supplier
 * payments, refunds from suppliers and customer credit refunds.
 */
export function MoneyDialog({
  open,
  onOpenChange,
  title,
  description,
  target,
  maxAmount,
  withDate,
  extra,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: ReactNode;
  target?: number;
  maxAmount?: number;
  withDate?: boolean;
  extra?: ReactNode;
  submitLabel: string;
  onSubmit: (args: { splits: PaymentSplit[]; note: string; date?: string }) => Promise<unknown>;
}) {
  const { accounts } = useShowroom();
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setSplits([defaultSplit(accounts, Math.max(0, Math.round(target || 0)))]);
      setNote('');
      setDate(todayStr());
    }
  }
  const amount = splitsTotal(splits);
  const tooMuch = maxAmount !== undefined && amount > maxAmount + 0.5;

  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit({ splits, note, date: withDate ? date : undefined });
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
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-4">
          <PaymentSplitsEditor value={splits} onChange={setSplits} target={target} />
          {tooMuch && <p className="text-sm text-destructive">At most {rs(maxAmount!)}.</p>}
          {extra}
          <div className={cn('grid gap-3', withDate && 'sm:grid-cols-[160px_1fr]')}>
            {withDate && (
              <Field label="Date">
                <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
              </Field>
            )}
            <Field label="Note">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || amount <= 0 || tooMuch}>
            {submitLabel} {amount > 0 ? rs(amount) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Add or edit a supplier. */
export function SupplierFormDialog({
  open,
  onOpenChange,
  supplier,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  supplier?: Supplier;
  onSaved?: (s: Supplier) => void;
}) {
  const { saveSupplier } = useShowroom();
  const [form, setForm] = useState<Partial<Supplier>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(supplier ? { ...supplier } : { openingBalance: 0 });
  }
  const set = (patch: Partial<Supplier>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setBusy(true);
    try {
      const s = await saveSupplier(form);
      toast.success(supplier ? 'Supplier updated' : 'Supplier added');
      onSaved?.(s);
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
          <DialogTitle>{supplier ? 'Edit supplier' : 'New supplier'}</DialogTitle>
          <DialogDescription>Scooters only enter stock on a supplier's purchase invoice.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </Field>
          <Field label="Company">
            <Input value={form.company || ''} onChange={(e) => set({ company: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone || ''} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" />
          </Field>
          <Field label="NTN (optional)">
            <Input value={form.ntn || ''} onChange={(e) => set({ ntn: e.target.value })} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Textarea value={form.address || ''} onChange={(e) => set({ address: e.target.value })} rows={2} />
          </Field>
          <Field label="Opening balance (we owe them at go-live)" hint="+ we owe them · − they owe us">
            <NumberInput value={form.openingBalance ?? 0} onChange={(n) => set({ openingBalance: n })} />
          </Field>
          <Field label="Notes">
            <Input value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
          {supplier && (
            <Field label="Status">
              <Select value={form.isActive === false ? 'inactive' : 'active'} onValueChange={(v) => set({ isActive: v === 'active' })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !form.name?.trim()}>
            {supplier ? 'Save' : 'Add supplier'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

