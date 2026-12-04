import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useShowroom } from '@/contexts/useShowroom';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { Field, NumberInput } from '@/components/showroom/common';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { rs, todayStr } from '@/lib/showroom/format';
import type { Account, Expense, PaymentMethod, RecurringExpense } from '@/types/showroom';

/** The payment method that matches where the money came from. */
function methodForAccount(account: Account | undefined): PaymentMethod {
  if (!account) return 'cash';
  if (account.type === 'cash') return 'cash';
  if (account.type === 'bank') return 'bank';
  return /easy/i.test(account.name) ? 'easypaisa' : 'jazzcash';
}

function AccountSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { accounts } = useShowroom();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger>
        <SelectValue placeholder="Cash, bank or wallet" />
      </SelectTrigger>
      <SelectContent>
        {accounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name} <span className="text-muted-foreground">({a.type})</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const NEW_CATEGORY = '__new__';

/** Category dropdown with an "Add new category" option that saves the category for everyone. */
function CategorySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { settings, addExpenseCategory } = useShowroom();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const options = settings.expenseCategories.includes(value) || !value ? settings.expenseCategories : [value, ...settings.expenseCategories];

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const saved = await addExpenseCategory(name);
      onChange(saved);
      toast.success(`Category "${saved}" added`);
      setName('');
      setAdding(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (adding) {
    return (
      <div className="flex gap-2">
        <Input
          autoFocus
          value={name}
          maxLength={40}
          placeholder="New category name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void add();
            }
            if (e.key === 'Escape') setAdding(false);
          }}
        />
        <Button type="button" size="sm" onClick={() => void add()} disabled={busy || !name.trim()}>
          Add
        </Button>
        <Button type="button" size="icon" variant="ghost" className="shrink-0" onClick={() => setAdding(false)} title="Cancel">
          <X className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (v === NEW_CATEGORY) setAdding(true);
        else onChange(v);
      }}
    >
      <SelectTrigger>
        <SelectValue placeholder="Choose a category" />
      </SelectTrigger>
      <SelectContent>
        {options.map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
        <SelectItem value={NEW_CATEGORY} className="font-medium text-primary">
          <span className="flex items-center gap-1">
            <Plus className="h-3.5 w-3.5" /> Add new category
          </span>
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

/** Add an expense (any role) or edit one (Admin). The receipt photo can be added once it is saved. */
export function ExpenseFormDialog({ open, onOpenChange, expense }: { open: boolean; onOpenChange: (o: boolean) => void; expense?: Expense }) {
  const { saveExpense, accounts, derived } = useShowroom();
  const [form, setForm] = useState<Partial<Expense>>({});
  const [saved, setSaved] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setForm(expense ? { ...expense } : { date: todayStr(), accountId: accounts.find((a) => a.type === 'cash')?.id || accounts[0]?.id, amount: 0 });
      setSaved(null);
    }
  }
  const set = (patch: Partial<Expense>) => setForm((f) => ({ ...f, ...patch }));
  const unit = form.unitId ? derived.unitById.get(form.unitId) : undefined;
  const model = unit ? derived.modelById.get(unit.modelId) : undefined;

  const submit = async () => {
    setBusy(true);
    try {
      const e = await saveExpense({ ...form, method: methodForAccount(derived.accountById.get(form.accountId || '')) });
      toast.success(expense ? `Expense ${e.number} updated` : `Expense ${e.number} saved`);
      if (expense) onOpenChange(false);
      else setSaved(e);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const target = saved || expense;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{expense ? `Edit expense ${expense.number}` : saved ? `Expense ${saved.number} saved` : 'Add expense'}</DialogTitle>
          <DialogDescription>
            {saved ? 'Add a photo of the bill or receipt if you have one.' : 'Say where the money came from, so the cash book and profit stay correct.'}
          </DialogDescription>
        </DialogHeader>
        {!saved && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" required>
              <Input type="date" value={form.date || ''} max={todayStr()} onChange={(e) => set({ date: e.target.value })} />
            </Field>
            <Field label="Category" required>
              <CategorySelect value={form.category || ''} onChange={(v) => set({ category: v })} />
            </Field>
            <Field label="Amount (Rs)" required>
              <NumberInput value={form.amount || ''} onChange={(n) => set({ amount: n })} min={0} autoFocus />
            </Field>
            <Field label="Paid from" required>
              <AccountSelect value={form.accountId || ''} onChange={(v) => set({ accountId: v })} />
            </Field>
            <Field
              label="Linked scooter (optional)"
              className="sm:col-span-2"
              hint="For a repair or transport cost of one scooter: the amount is added to that scooter's cost, so its profit stays true."
            >
              {unit ? (
                <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <Bike className="h-4 w-4 text-muted-foreground" />
                    {model ? `${model.brand} ${model.name}` : 'Scooter'} · {unit.color} · <span className="font-mono">{unit.chassisNo}</span>
                  </span>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => set({ unitId: undefined })} title="Remove link">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <UnitScanInput statuses={['in_stock', 'booked', 'sold_due', 'sold_paid', 'returned']} onSelect={(u) => set({ unitId: u.id })} />
              )}
            </Field>
            <Field label="Note" className="sm:col-span-2">
              <Input value={form.note || ''} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Showroom rent for December" />
            </Field>
          </div>
        )}
        {target && <AttachmentsPanel ownerType="expense" ownerId={target.id} kinds={['receipt']} title="Receipt / bill photo" max={3} />}
        <DialogFooter>
          {saved ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void submit()} disabled={busy || !(Number(form.amount) > 0)}>
                {expense ? 'Save changes' : `Save expense${Number(form.amount) > 0 ? ` ${rs(Number(form.amount))}` : ''}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A monthly reminder (rent, salaries). Never posted on its own. */
export function RecurringFormDialog({
  open,
  onOpenChange,
  item,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item?: RecurringExpense;
}) {
  const { saveRecurringExpense, accounts } = useShowroom();
  const [form, setForm] = useState<Partial<RecurringExpense>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(item ? { ...item } : { dayOfMonth: 1, amount: 0, isActive: true, accountId: accounts[0]?.id });
  }
  const set = (patch: Partial<RecurringExpense>) => setForm((f) => ({ ...f, ...patch }));
  const submit = async () => {
    setBusy(true);
    try {
      await saveRecurringExpense(form);
      toast.success('Recurring expense saved');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? 'Edit recurring expense' : 'New recurring expense'}</DialogTitle>
          <DialogDescription>A reminder each month. It is posted only when someone clicks "Post now".</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category" required>
            <CategorySelect value={form.category || ''} onChange={(v) => set({ category: v })} />
          </Field>
          <Field label="Usual amount (Rs)">
            <NumberInput value={form.amount || ''} onChange={(n) => set({ amount: n })} min={0} />
          </Field>
          <Field label="Day of month" hint="1 to 28">
            <NumberInput value={form.dayOfMonth || 1} onChange={(n) => set({ dayOfMonth: n })} min={1} step={1} />
          </Field>
          <Field label="Usually paid from">
            <AccountSelect value={form.accountId || ''} onChange={(v) => set({ accountId: v })} />
          </Field>
          <Field label="Note" className="sm:col-span-2">
            <Input value={form.note || ''} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Staff salaries" />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: v })} /> Active (show the reminder)
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Posts this month's entry of a recurring expense. */
export function PostRecurringDialog({ item, onOpenChange }: { item: RecurringExpense | null; onOpenChange: (o: boolean) => void }) {
  const { postRecurringExpense, accounts } = useShowroom();
  const [amount, setAmount] = useState(0);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if ((item?.id || null) !== lastId) {
    setLastId(item?.id || null);
    if (item) {
      setAmount(item.amount);
      setAccountId(item.accountId && accounts.some((a) => a.id === item.accountId) ? item.accountId : accounts[0]?.id || '');
      setDate(todayStr());
    }
  }
  const submit = async () => {
    if (!item) return;
    setBusy(true);
    try {
      const e = await postRecurringExpense(item.id, { amount, accountId, date });
      toast.success(`Posted as ${e.number}`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Post {item?.category}</DialogTitle>
          <DialogDescription>Saves this month's expense. Change the amount if it is different this time.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Amount (Rs)" required>
            <NumberInput value={amount || ''} onChange={setAmount} min={0} autoFocus />
          </Field>
          <Field label="Paid from" required>
            <AccountSelect value={accountId} onChange={setAccountId} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !(amount > 0) || !accountId}>
            Post {amount > 0 ? rs(amount) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UnitLink({ unitId }: { unitId?: string }) {
  const { derived, data } = useShowroom();
  if (!unitId) return <span className="text-muted-foreground">-</span>;
  const u = derived.unitById.get(unitId) || data.units.find((x) => x.id === unitId);
  if (!u) return <span className="text-muted-foreground">-</span>;
  return (
    <Link to={`/stock/units/${u.id}`} className="font-mono text-xs text-primary hover:underline">
      {u.chassisNo}
    </Link>
  );
}
