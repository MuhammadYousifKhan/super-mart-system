import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { formatPKR } from '@/pages/Analytics';
import {
  EXPENSE_PAYMENT_METHODS,
  PAY_KIND_LABELS,
  SALARY_CATEGORY_ID,
  dailyPayStatus,
  isValidMonth,
  monthLabel,
  monthOf,
  monthlyPayStatus,
  staffPaymentDescription,
} from '@/lib/expenses';
import { parseAmount } from '@/lib/ledger';
import { round2, trimNumber } from '@/lib/quantity';
import { todayLocal } from '@/lib/dates';
import type { Expense, ExpensePaymentMethod, StaffPayKind } from '@/types/pos';

interface PayStaffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Staff member to pay (can still be changed in the dialog). */
  staffId?: string;
  /** Month the payment is for, YYYY-MM (this month when left out). */
  month?: string;
  /** A staff payment to edit. */
  payment?: Expense | null;
}

/**
 * Pays a staff member: salary, advance or bonus for a month (monthly staff), or days x daily wage
 * (daily-wage staff). Saved as an expense under "Salaries & Wages".
 */
export function PayStaffDialog({ open, onOpenChange, staffId: initialStaffId, month: initialMonth, payment }: PayStaffDialogProps) {
  const { staff, expenses, addExpense, updateExpense } = useStore();
  const [staffId, setStaffId] = useState('');
  const [kind, setKind] = useState<StaffPayKind>('salary');
  const [month, setMonth] = useState(monthOf(todayLocal()));
  const [days, setDays] = useState('');
  const [amount, setAmount] = useState('');
  // Once the amount is typed by hand it is no longer filled in from the salary or days.
  const [amountTouched, setAmountTouched] = useState(false);
  const [date, setDate] = useState(todayLocal());
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('cash');
  const [note, setNote] = useState('');

  const member = staff.find((s) => s.id === staffId);
  const daily = member?.payType === 'daily';

  useEffect(() => {
    if (!open) return;
    if (payment) {
      const paidTo = staff.find((s) => s.id === payment.staffId);
      setStaffId(payment.staffId || '');
      setKind(payment.payKind || (paidTo?.payType === 'daily' ? 'wage' : 'salary'));
      setMonth(payment.salaryMonth || monthOf(payment.date));
      setDays(payment.daysWorked ? String(payment.daysWorked) : '');
      setAmount(String(payment.amount));
      setAmountTouched(true);
      setDate(payment.date);
      setPaymentMethod(payment.paymentMethod || 'cash');
      // A description the app wrote itself is shown as empty, so it follows changes made here.
      const auto =
        paidTo && payment.payKind
          ? staffPaymentDescription(payment.staffName || paidTo.name, payment.payKind, {
              salaryMonth: payment.salaryMonth,
              daysWorked: payment.daysWorked,
            })
          : '';
      setNote(payment.description === auto ? '' : payment.description);
      return;
    }
    const first = staff.find((s) => s.id === initialStaffId);
    setStaffId(first?.id || '');
    setKind(first?.payType === 'daily' ? 'wage' : 'salary');
    setMonth(isValidMonth(initialMonth) ? initialMonth : monthOf(todayLocal()));
    setDays('');
    setAmount('');
    setAmountTouched(false);
    setDate(todayLocal());
    setPaymentMethod('cash');
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Other payments for the same month (the one being edited left out), to show what is still owed.
  const otherExpenses = useMemo(() => (payment ? expenses.filter((e) => e.id !== payment.id) : expenses), [expenses, payment]);
  const monthly = member && !daily && isValidMonth(month) ? monthlyPayStatus(member, otherExpenses, month) : null;
  const dailyStatus = member && daily && isValidMonth(month) ? dailyPayStatus(member, otherExpenses, month) : null;

  const dayCount = Number(days);
  const validDays = days.trim() !== '' && Number.isFinite(dayCount) && dayCount > 0;

  // Suggested amount: what is left of the month's salary, or days x wage.
  const suggested = (() => {
    if (!member) return null;
    if (daily && kind === 'wage') return validDays ? round2(dayCount * member.payRate) : null;
    if (!daily && kind === 'salary' && monthly) return monthly.remaining > 0 ? monthly.remaining : null;
    return null;
  })();

  // Until the amount is typed by hand it shows the suggestion.
  const shownAmount = amountTouched ? amount : suggested !== null ? String(suggested) : '';

  const staffOptions = useMemo(
    () =>
      [...staff]
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))
        .map((s) => ({
          value: s.id,
          label: s.isActive ? s.name : `${s.name} (left)`,
          hint: `${s.payType === 'monthly' ? 'Monthly' : 'Daily'} ${formatPKR(s.payRate)}${s.designation ? ` · ${s.designation}` : ''}`,
          keywords: [s.phone, s.cnic].filter(Boolean).join(' '),
        })),
    [staff]
  );

  const kinds: StaffPayKind[] = daily ? ['wage', 'advance', 'bonus'] : ['salary', 'advance', 'bonus'];
  const value = parseAmount(shownAmount);
  const autoDescription =
    member && kind
      ? staffPaymentDescription(member.name, kind, {
          salaryMonth: month,
          daysWorked: daily && kind === 'wage' && validDays ? dayCount : undefined,
        })
      : '';

  const save = () => {
    if (!member) {
      toast.error('Choose the staff member');
      return;
    }
    if (!isValidMonth(month)) {
      toast.error('Choose the month the payment is for');
      return;
    }
    if (daily && kind === 'wage' && !validDays) {
      toast.error('Enter the number of days worked');
      return;
    }
    if (value === null) {
      toast.error('Enter an amount above 0 with at most 2 decimals');
      return;
    }
    const input = {
      categoryId: payment?.categoryId || SALARY_CATEGORY_ID,
      amount: value,
      date,
      paymentMethod,
      description: note.trim(),
      staffId: member.id,
      payKind: kind,
      salaryMonth: month,
      daysWorked: daily && kind === 'wage' ? round2(dayCount) : undefined,
    };
    const saved = payment ? updateExpense(payment.id, input) : addExpense(input);
    if (!saved) return;
    toast.success(payment ? 'Payment updated' : `${PAY_KIND_LABELS[kind]} of ${formatPKR(value)} paid to ${member.name}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{payment ? 'Edit Staff Payment' : 'Pay Staff'}</DialogTitle>
          <DialogDescription>Saved as an expense under Salaries &amp; Wages.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="pay-staff">Staff member *</Label>
            <SearchableSelect
              id="pay-staff"
              value={staffId}
              onChange={(id) => {
                setStaffId(id);
                const next = staff.find((s) => s.id === id);
                setKind(next?.payType === 'daily' ? 'wage' : 'salary');
                setAmountTouched(false);
              }}
              options={staffOptions}
              placeholder="Choose a staff member"
              searchPlaceholder="Name, phone or CNIC..."
              emptyText="No staff found. Add staff in the Staff tab."
            />
          </div>

          {member && (
            <>
              <div className="space-y-2">
                <Label>Payment for</Label>
                <ToggleGroup
                  type="single"
                  value={kind}
                  onValueChange={(v) => {
                    if (!v) return;
                    setKind(v as StaffPayKind);
                    setAmountTouched(false);
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  {kinds.map((k) => (
                    <ToggleGroupItem key={k} value={k} className="border">
                      {PAY_KIND_LABELS[k]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="pay-month">For month *</Label>
                  <Input
                    id="pay-month"
                    type="month"
                    value={month}
                    onChange={(e) => {
                      setMonth(e.target.value);
                      setAmountTouched(false);
                    }}
                  />
                </div>
                {daily && kind === 'wage' ? (
                  <div className="space-y-2">
                    <Label htmlFor="pay-days">Days worked * (× {formatPKR(member.payRate)})</Label>
                    <Input
                      id="pay-days"
                      type="number"
                      min="0"
                      step="0.5"
                      value={days}
                      onChange={(e) => setDays(e.target.value)}
                      placeholder="e.g., 6"
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="pay-date-top">Paid on *</Label>
                    <Input id="pay-date-top" type="date" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                )}
              </div>

              {monthly && (
                <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-0.5">
                  <p className="font-medium">{monthLabel(month)}</p>
                  {monthly.due === 0 ? (
                    <p className="text-muted-foreground">No salary due: {member.name} joined after this month.</p>
                  ) : (
                    <p className="text-muted-foreground">
                      Salary {formatPKR(monthly.due)} · paid {formatPKR(monthly.paid)}
                      {monthly.advances > 0 && ` (incl. advances ${formatPKR(monthly.advances)})`} · remaining{' '}
                      <span className={monthly.remaining > 0 ? 'font-medium text-foreground' : 'font-medium text-success'}>
                        {formatPKR(monthly.remaining)}
                      </span>
                    </p>
                  )}
                  {monthly.bonus > 0 && <p className="text-muted-foreground">Bonus paid: {formatPKR(monthly.bonus)}</p>}
                  {value !== null && kind !== 'bonus' && monthly.due > 0 && (
                    <p>
                      After this payment: remaining{' '}
                      <span className="font-medium">{formatPKR(round2(monthly.remaining - value))}</span>
                      {monthly.remaining - value < 0 && ' (paid more than the salary)'}
                    </p>
                  )}
                </div>
              )}
              {dailyStatus && (
                <div className="rounded-md border bg-muted/40 p-3 text-sm">
                  <p className="font-medium">{monthLabel(month)}</p>
                  <p className="text-muted-foreground">
                    Already paid: {trimNumber(dailyStatus.days, 1)} day{dailyStatus.days === 1 ? '' : 's'},{' '}
                    {formatPKR(dailyStatus.paid)}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="pay-amount">Amount (Rs.) *</Label>
                  <Input
                    id="pay-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={shownAmount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setAmountTouched(true);
                    }}
                    autoFocus={!(daily && kind === 'wage')}
                  />
                  {suggested !== null && amountTouched && value !== suggested && (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={() => setAmountTouched(false)}
                    >
                      Use {formatPKR(suggested)}
                    </button>
                  )}
                </div>
                {daily && kind === 'wage' ? (
                  <div className="space-y-2">
                    <Label htmlFor="pay-date">Paid on *</Label>
                    <Input id="pay-date" type="date" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                ) : (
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
                )}
              </div>

              {daily && kind === 'wage' && (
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
              )}

              <div className="space-y-2">
                <Label htmlFor="pay-note">Note</Label>
                <Input
                  id="pay-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={autoDescription || 'Optional'}
                  maxLength={300}
                />
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!member}>
              {payment ? 'Save Changes' : value !== null ? `Pay ${formatPKR(value)}` : 'Pay'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
