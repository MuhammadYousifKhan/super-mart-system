import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Edit, HandCoins, History, Trash2 } from 'lucide-react';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { SearchInput } from '@/components/common/SearchInput';
import { matchesSearch } from '@/lib/search';
import { PayStaffDialog } from '@/components/expenses/PayStaffDialog';
import { formatPKR } from '@/pages/Analytics';
import { fmtDay } from '@/lib/datePresets';
import { todayLocal } from '@/lib/dates';
import {
  PAY_KIND_LABELS,
  dailyPayStatus,
  isValidMonth,
  monthLabel,
  monthOf,
  monthlyPayStatus,
  paymentMethodLabel,
  shiftMonth,
} from '@/lib/expenses';
import { round2, trimNumber } from '@/lib/quantity';
import type { Expense, Staff } from '@/types/pos';

type PayTypeFilter = 'all' | 'monthly' | 'daily';

/** Salaries tab: for a chosen month, what each staff member is owed and has been paid. */
export function SalariesPanel() {
  const { staff, expenses } = useStore();
  const [month, setMonth] = useState(monthOf(todayLocal()));
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<PayTypeFilter>('all');
  const [showLeft, setShowLeft] = useState(false);
  const [pay, setPay] = useState<{ staffId?: string } | null>(null);
  const [historyFor, setHistoryFor] = useState<Staff | null>(null);

  const validMonth = isValidMonth(month);
  // Staff who left are hidden unless asked for, or they were paid for this month.
  const paidThisMonth = useMemo(
    () => new Set(expenses.filter((e) => e.staffId && (e.salaryMonth ?? monthOf(e.date)) === month).map((e) => e.staffId)),
    [expenses, month]
  );
  const listed = staff
    .filter((s) => showLeft || s.isActive || paidThisMonth.has(s.id))
    .filter((s) => matchesSearch(search, s.name, s.designation, s.phone, s.cnic))
    .sort((a, b) => a.name.localeCompare(b.name));

  const monthlyRows = validMonth
    ? listed.filter((s) => s.payType === 'monthly').map((s) => ({ member: s, status: monthlyPayStatus(s, expenses, month) }))
    : [];
  const dailyRows = validMonth
    ? listed.filter((s) => s.payType === 'daily').map((s) => ({ member: s, status: dailyPayStatus(s, expenses, month) }))
    : [];

  const totals = {
    due: round2(monthlyRows.reduce((s, r) => s + r.status.due, 0)),
    salaryPaid: round2(monthlyRows.reduce((s, r) => s + r.status.paid, 0)),
    remaining: round2(monthlyRows.reduce((s, r) => s + Math.max(r.status.remaining, 0), 0)),
    bonus: round2(monthlyRows.reduce((s, r) => s + r.status.bonus, 0)),
    daily: round2(dailyRows.reduce((s, r) => s + r.status.paid, 0)),
  };

  const statusBadge = (due: number, paid: number, remaining: number) => {
    if (due === 0) return <Badge variant="outline">Not joined yet</Badge>;
    if (remaining <= 0) return <Badge className="bg-success/15 text-success border-success/30 hover:bg-success/15">Paid</Badge>;
    if (paid > 0) return <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 hover:bg-amber-500/15">Partly paid</Badge>;
    return <Badge variant="destructive">Unpaid</Badge>;
  };

  const nameCell = (s: Staff) => (
    <div>
      <p className="font-medium">
        {s.name}
        {!s.isActive && (
          <Badge variant="outline" className="ml-2 text-[10px]">
            Left
          </Badge>
        )}
      </p>
      {s.designation && <p className="text-xs text-muted-foreground">{s.designation}</p>}
    </div>
  );

  const actions = (s: Staff) => (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => setPay({ staffId: s.id })}>
        <HandCoins className="mr-1 h-4 w-4" />
        Pay
      </Button>
      <Button size="icon" variant="ghost" title="Payment history" onClick={() => setHistoryFor(s)}>
        <History className="h-4 w-4" />
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Month</Label>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" title="Previous month" onClick={() => validMonth && setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input type="month" className="w-40" value={month} onChange={(e) => setMonth(e.target.value)} />
            <Button size="icon" variant="outline" title="Next month" onClick={() => validMonth && setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Paid by</Label>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as PayTypeFilter)}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All staff</SelectItem>
              <SelectItem value="monthly">Monthly salary</SelectItem>
              <SelectItem value="daily">Daily wage</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Search staff..." className="w-full sm:w-64" />
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Switch checked={showLeft} onCheckedChange={setShowLeft} />
          Show staff who left
        </label>
        <Button className="ml-auto" onClick={() => setPay({})} disabled={staff.length === 0}>
          <HandCoins className="mr-1.5 h-4 w-4" />
          Pay Staff
        </Button>
      </div>

      {staff.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            No staff yet. Add your staff in the Staff tab, then pay them here.
          </CardContent>
        </Card>
      ) : !validMonth ? (
        <p className="text-sm text-muted-foreground">Choose a month.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label={`Salaries for ${monthLabel(month)}`} value={formatPKR(totals.due)} hint="Monthly staff" />
            <SummaryCard label="Salary paid" value={formatPKR(totals.salaryPaid)} hint="Salary and advances for the month" />
            <SummaryCard
              label="Salary remaining"
              value={formatPKR(totals.remaining)}
              tone={totals.remaining > 0 ? 'bad' : 'good'}
              hint={totals.bonus > 0 ? `Bonuses paid: ${formatPKR(totals.bonus)}` : undefined}
            />
            <SummaryCard label="Daily wages paid" value={formatPKR(totals.daily)} hint="Daily-wage staff, this month" />
          </div>

          {typeFilter !== 'daily' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Monthly salary staff</CardTitle>
                <CardDescription>Advances count towards the month's salary; bonuses are extra.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead className="text-right">Salary</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Advances</TableHead>
                        <TableHead className="text-right">Bonus</TableHead>
                        <TableHead className="text-right">Remaining</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {monthlyRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="py-6 text-center text-muted-foreground">
                            No monthly staff{search ? ' match this search' : ''}.
                          </TableCell>
                        </TableRow>
                      ) : (
                        monthlyRows.map(({ member, status }) => (
                          <TableRow key={member.id}>
                            <TableCell>{nameCell(member)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatPKR(status.due)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatPKR(status.paid)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                              {status.advances > 0 ? formatPKR(status.advances) : '-'}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                              {status.bonus > 0 ? formatPKR(status.bonus) : '-'}
                            </TableCell>
                            <TableCell
                              className={`text-right font-semibold whitespace-nowrap ${status.remaining > 0 ? 'text-destructive' : ''}`}
                            >
                              {formatPKR(status.remaining)}
                            </TableCell>
                            <TableCell>{statusBadge(status.due, status.paid, status.remaining)}</TableCell>
                            <TableCell>{actions(member)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {typeFilter !== 'monthly' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Daily wage staff</CardTitle>
                <CardDescription>Paid for the days they work: days × wage per day.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead className="text-right">Wage per day</TableHead>
                        <TableHead className="text-right">Days paid</TableHead>
                        <TableHead className="text-right">Paid this month</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dailyRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                            No daily-wage staff{search ? ' match this search' : ''}.
                          </TableCell>
                        </TableRow>
                      ) : (
                        dailyRows.map(({ member, status }) => (
                          <TableRow key={member.id}>
                            <TableCell>{nameCell(member)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatPKR(member.payRate)}</TableCell>
                            <TableCell className="text-right">{trimNumber(status.days, 1)}</TableCell>
                            <TableCell className="text-right font-semibold whitespace-nowrap">{formatPKR(status.paid)}</TableCell>
                            <TableCell>{actions(member)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <PayStaffDialog open={!!pay} onOpenChange={(open) => !open && setPay(null)} staffId={pay?.staffId} month={month} />
      <StaffHistoryDialog member={historyFor} onOpenChange={(open) => !open && setHistoryFor(null)} />
    </div>
  );
}

function SummaryCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-1 text-xl font-bold ${tone === 'bad' ? 'text-destructive' : tone === 'good' ? 'text-success' : ''}`}>
          {value}
        </p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** Every payment made to one staff member, newest first, with edit and delete. */
export function StaffHistoryDialog({ member, onOpenChange }: { member: Staff | null; onOpenChange: (open: boolean) => void }) {
  const { expenses, deleteExpense } = useStore();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const payments = member
    ? expenses
        .filter((e) => e.staffId === member.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    : [];
  const shown = payments.filter((e) =>
    matchesSearch(
      search,
      e.description,
      e.payKind ? PAY_KIND_LABELS[e.payKind] : '',
      e.salaryMonth ? monthLabel(e.salaryMonth) : '',
      fmtDay(e.date),
      e.amount,
      paymentMethodLabel(e.paymentMethod)
    )
  );
  const total = round2(shown.reduce((s, e) => s + e.amount, 0));

  const confirmDelete = () => {
    if (!deleting) return;
    if (deleteExpense(deleting.id)) toast.success('Payment deleted');
    setDeleting(null);
  };

  return (
    <>
      <Dialog
        open={!!member}
        onOpenChange={(open) => {
          if (!open) setSearch('');
          onOpenChange(open);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Payments to {member?.name}</DialogTitle>
            <DialogDescription>
              {member?.payType === 'monthly'
                ? `Monthly salary ${formatPKR(member?.payRate ?? 0)}`
                : `Daily wage ${formatPKR(member?.payRate ?? 0)} per day`}
              {member?.joiningDate ? ` · joined ${fmtDay(member.joiningDate)}` : ''}
            </DialogDescription>
          </DialogHeader>
          {payments.length > 3 && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search payments (month, type, amount)..."
              resultCount={{ shown: shown.length, total: payments.length }}
            />
          )}
          <div className="max-h-[420px] overflow-auto rounded-md border">
            <Table>
              <TableHeader className="sticky top-0 bg-muted">
                <TableRow>
                  <TableHead>Paid on</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Paid by</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      {payments.length === 0 ? 'No payments yet.' : 'No payment matches this search.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  shown.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap">{fmtDay(e.date)}</TableCell>
                      <TableCell className="whitespace-nowrap">{e.salaryMonth ? monthLabel(e.salaryMonth) : '-'}</TableCell>
                      <TableCell>
                        {e.payKind ? PAY_KIND_LABELS[e.payKind] : '-'}
                        {e.description && <span className="block text-[11px] text-muted-foreground">{e.description}</span>}
                      </TableCell>
                      <TableCell className="text-right">{e.daysWorked ? trimNumber(e.daysWorked, 1) : '-'}</TableCell>
                      <TableCell className="text-right font-medium whitespace-nowrap">{formatPKR(e.amount)}</TableCell>
                      <TableCell className="whitespace-nowrap">{paymentMethodLabel(e.paymentMethod)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon" title="Edit" onClick={() => setEditing(e)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Delete" onClick={() => setDeleting(e)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {shown.length > 0 && (
            <p className="text-right text-sm">
              Total{search ? ' (shown)' : ''}: <span className="font-semibold">{formatPKR(total)}</span>
            </p>
          )}
        </DialogContent>
      </Dialog>

      <PayStaffDialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)} payment={editing} />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete payment</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && (
                <>
                  Delete the {deleting.payKind ? PAY_KIND_LABELS[deleting.payKind].toLowerCase() : 'payment'} of{' '}
                  {formatPKR(deleting.amount)} paid on {fmtDay(deleting.date)}? It is also removed from Expenses.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
