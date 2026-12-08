import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { EXPENSE_PAYMENT_METHODS } from '@/lib/expenses';
import { parseAmount } from '@/lib/ledger';
import { todayLocal } from '@/lib/dates';
import type { Expense, ExpensePaymentMethod } from '@/types/pos';

interface ExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The expense to edit; leave out to add a new one. */
  expense?: Expense | null;
  /** Category picked when adding (e.g. the one the list is filtered on). */
  defaultCategoryId?: string;
}

/** Add or edit a day-to-day shop expense (rent, bills, tea, repairs ...). Staff pay has its own dialog. */
export function ExpenseDialog({ open, onOpenChange, expense, defaultCategoryId }: ExpenseDialogProps) {
  const { expenseCategories, addExpense, updateExpense } = useStore();
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('cash');
  const [description, setDescription] = useState('');

  // Fill the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setCategoryId(expense?.categoryId || defaultCategoryId || '');
    setAmount(expense ? String(expense.amount) : '');
    setDate(expense?.date || todayLocal());
    setPaymentMethod(expense?.paymentMethod || 'cash');
    setDescription(expense?.description || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const categoryOptions = useMemo(
    () =>
      [...expenseCategories]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ value: c.id, label: c.name, hint: c.description })),
    [expenseCategories]
  );

  const save = () => {
    if (!categoryId) {
      toast.error('Choose a category');
      return;
    }
    const value = parseAmount(amount);
    if (value === null) {
      toast.error('Enter an amount above 0 with at most 2 decimals');
      return;
    }
    const input = { categoryId, amount: value, date, paymentMethod, description: description.trim() };
    const saved = expense ? updateExpense(expense.id, input) : addExpense(input);
    if (!saved) return;
    toast.success(expense ? 'Expense updated' : 'Expense added');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{expense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
          <DialogDescription>Money spent from the shop: rent, bills, tea, repairs and so on.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="expense-category">Category *</Label>
            <SearchableSelect
              id="expense-category"
              value={categoryId}
              onChange={setCategoryId}
              options={categoryOptions}
              placeholder="Choose a category"
              searchPlaceholder="Search categories..."
              emptyText="No category found"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="expense-amount">Amount (Rs.) *</Label>
              <Input
                id="expense-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="expense-date">Date *</Label>
              <Input id="expense-date" type="date" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Paid by</Label>
            <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as ExpensePaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPENSE_PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expense-description">Details</Label>
            <Input
              id="expense-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., December electricity bill"
              maxLength={300}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{expense ? 'Save Changes' : 'Add Expense'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
