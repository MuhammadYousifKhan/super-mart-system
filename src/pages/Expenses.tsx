import { useMemo, useState } from 'react';
import { Banknote, CalendarClock, Download, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { ALL_BRANCHES, BranchSelect, EmptyState, Page, PageHeader, StatTile, inBranch } from '@/components/showroom/common';
import { DateRangeFilter } from '@/components/showroom/expenses/DateRangeFilter';
import { PRESET_LABEL, inRange, rangeFor, type DateRange } from '@/components/showroom/expenses/dateRange';
import { ExpenseFormDialog, PostRecurringDialog, RecurringFormDialog, UnitLink } from '@/components/showroom/expenses/ExpenseDialogs';
import { ConfirmDialog } from '@/components/showroom/settings/ConfirmDialog';
import { downloadCsv, printReport, type ReportColumn } from '@/lib/reportExport';
import { fmtDate, fmtMonth, round2, rs, todayStr } from '@/lib/showroom/format';
import type { Expense, RecurringExpense } from '@/types/showroom';
import { useShowMore } from '@/components/showroom/showMore';

const ALL = '__all__';

export default function Expenses() {
  const { data, derived, settings, deleteExpense, deleteRecurringExpense } = useShowroom();
  const { can } = useAuth();
  const [range, setRange] = useState<DateRange>(() => rangeFor('month'));
  const [category, setCategory] = useState(ALL);
  const [account, setAccount] = useState(ALL);
  const [branch, setBranch] = useState(ALL_BRANCHES);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | undefined>();
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [recurringForm, setRecurringForm] = useState<{ open: boolean; item?: RecurringExpense }>({ open: false });
  const [posting, setPosting] = useState<RecurringExpense | null>(null);
  const [removingRecurring, setRemovingRecurring] = useState<RecurringExpense | null>(null);

  const all = useMemo(() => data.expenses.filter((e) => !e.isDeleted), [data.expenses]);
  const categories = useMemo(() => [...new Set([...settings.expenseCategories, ...all.map((e) => e.category)])].sort(), [settings.expenseCategories, all]);
  const accountList = useMemo(() => data.accounts.filter((a) => !a.isDeleted), [data.accounts]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all
      .filter((e) => inRange(e.date, range))
      .filter((e) => category === ALL || e.category === category)
      .filter((e) => account === ALL || e.accountId === account)
      .filter((e) => inBranch(e.branchId, branch))
      .filter((e) => {
        if (!t) return true;
        const unit = e.unitId ? derived.unitById.get(e.unitId) : undefined;
        return [e.number, e.category, e.note, e.userName, unit?.chassisNo, unit?.motorNo].some((v) => v?.toLowerCase().includes(t));
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  }, [all, range, category, account, branch, q, derived.unitById]);

  const total = round2(rows.reduce((s, e) => s + e.amount, 0));
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of rows) m.set(e.category, round2((m.get(e.category) || 0) + e.amount));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const linkedTotal = round2(rows.filter((e) => e.unitId).reduce((s, e) => s + e.amount, 0));

  const recurring = useMemo(() => data.recurring_expenses.filter((r) => !r.isDeleted).sort((a, b) => a.dayOfMonth - b.dayOfMonth), [data.recurring_expenses]);
  const thisMonth = todayStr().slice(0, 7);
  const todayDay = Number(todayStr().slice(8, 10));
  const isDue = (r: RecurringExpense) => r.isActive && r.lastPostedMonth !== thisMonth && todayDay >= r.dayOfMonth;

  const accountName = (id: string) => derived.accountById.get(id)?.name || data.accounts.find((a) => a.id === id)?.name || '-';
  const unitLabel = (id?: string) => (id ? derived.unitById.get(id)?.chassisNo || '' : '');
  const columns: ReportColumn<Expense>[] = [
    { header: 'No.', value: (e) => e.number },
    { header: 'Date', value: (e) => e.date, format: 'date' },
    { header: 'Category', value: (e) => e.category },
    { header: 'Amount', value: (e) => e.amount, format: 'money' },
    { header: 'Paid from', value: (e) => accountName(e.accountId) },
    { header: 'Scooter', value: (e) => unitLabel(e.unitId) },
    { header: 'Note', value: (e) => e.note || '' },
    { header: 'Entered by', value: (e) => e.userName },
  ];
  const period = range.preset === 'custom' ? `${fmtDate(range.from)} to ${fmtDate(range.to)}` : PRESET_LABEL[range.preset];

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteExpense(deleting.id);
      toast.success(`Expense ${deleting.number} deleted`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const confirmRemoveRecurring = async () => {
    if (!removingRecurring) return;
    try {
      await deleteRecurringExpense(removingRecurring.id);
      toast.success('Reminder removed');
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const { visible, more } = useShowMore(rows);
  return (
    <Page>
      <PageHeader
        title="Expenses"
        icon={<Banknote className="h-5 w-5" />}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add expense
          </Button>
        }
      />

      {recurring.some(isDue) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          <CalendarClock className="h-4 w-4 text-warning" />
          <span className="font-medium">Due this month:</span>
          {recurring.filter(isDue).map((r) => (
            <Button key={r.id} size="sm" variant="outline" className="h-7" onClick={() => setPosting(r)}>
              {r.category} {r.amount ? rs(r.amount) : ''} · Post now
            </Button>
          ))}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={`Total (${period})`} value={rs(total)} hint={`${rows.length} expense${rows.length === 1 ? '' : 's'}`} tone="primary" />
        {byCategory.slice(0, 2).map(([c, amt]) => (
          <StatTile key={c} label={c} value={rs(amt)} hint={total ? `${Math.round((amt / total) * 100)}% of total` : undefined} />
        ))}
        <StatTile label="Added to scooter costs" value={rs(linkedTotal)} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <DateRangeFilter value={range} onChange={setRange} />
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={account} onValueChange={setAccount}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All accounts</SelectItem>
            {accountList.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <BranchSelect value={branch} onChange={setBranch} />
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search note, number, chassis..." className="pl-9" />
        </div>
        <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => downloadCsv(`expenses-${todayStr()}`, columns, rows, ['', '', 'Total', total, '', '', '', ''])}>
          <Download className="mr-1.5 h-4 w-4" /> Excel
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!rows.length}
          onClick={() =>
            printReport({
              title: 'Expenses',
              storeName: settings.storeName,
              subtitle: period,
              summary: [['Total', rs(total)], ...byCategory.slice(0, 5).map(([c, a]) => [c, rs(a)] as [string, string])],
              columns,
              rows,
              footer: ['', '', 'Total', total, '', '', '', ''],
            })
          }
        >
          <Printer className="mr-1.5 h-4 w-4" /> Print
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Banknote className="h-8 w-8" />}
          title="No expenses in this period"
          text="Change the dates or filters, or add an expense."
          action={
            <Button onClick={() => setAdding(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add expense
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No.</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Paid from</TableHead>
                <TableHead>Scooter</TableHead>
                <TableHead>Note</TableHead>
                <TableHead>Entered by</TableHead>
                {can.editExpense && <TableHead className="w-20" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-mono text-xs">{e.number}</TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(e.date)}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{e.category}</Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{rs(e.amount)}</TableCell>
                  <TableCell className="whitespace-nowrap">{accountName(e.accountId)}</TableCell>
                  <TableCell>
                    <UnitLink unitId={e.unitId} />
                  </TableCell>
                  <TableCell className="max-w-[260px] truncate text-muted-foreground" title={e.note}>
                    {e.note || '-'}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{e.userName}</TableCell>
                  {can.editExpense && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={() => setEditing(e)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete" onClick={() => setDeleting(e)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-bold">
                  Total
                </TableCell>
                <TableCell className="text-right font-bold tabular-nums">{rs(total)}</TableCell>
                <TableCell colSpan={can.editExpense ? 5 : 4} />
              </TableRow>
            </TableFooter>
          </Table>
          {more}
        </div>
      )}

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Recurring expenses</CardTitle>
          </div>
          {can.editExpense && (
            <Button variant="outline" size="sm" onClick={() => setRecurringForm({ open: true })}>
              <Plus className="mr-1.5 h-4 w-4" /> New reminder
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {recurring.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recurring expenses yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Every month on</TableHead>
                    <TableHead>Paid from</TableHead>
                    <TableHead>Last posted</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recurring.map((r) => (
                    <TableRow key={r.id} className={r.isActive ? '' : 'opacity-60'}>
                      <TableCell>
                        <div className="font-medium">{r.category}</div>
                        {r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{rs(r.amount)}</TableCell>
                      <TableCell>Day {r.dayOfMonth}</TableCell>
                      <TableCell>{r.accountId ? accountName(r.accountId) : '-'}</TableCell>
                      <TableCell>{r.lastPostedMonth ? fmtMonth(r.lastPostedMonth) : 'Never'}</TableCell>
                      <TableCell>
                        {!r.isActive ? (
                          <Badge variant="outline">Paused</Badge>
                        ) : r.lastPostedMonth === thisMonth ? (
                          <Badge variant="outline" className="border-success/30 bg-success/15 text-success">
                            Posted this month
                          </Badge>
                        ) : isDue(r) ? (
                          <Badge variant="outline" className="border-warning/30 bg-warning/15 text-warning">
                            Due
                          </Badge>
                        ) : (
                          <Badge variant="outline">Upcoming</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {r.isActive && r.lastPostedMonth !== thisMonth && (
                            <Button size="sm" variant="outline" className="h-8" onClick={() => setPosting(r)}>
                              Post now
                            </Button>
                          )}
                          {can.editExpense && (
                            <>
                              <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={() => setRecurringForm({ open: true, item: r })}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Remove" onClick={() => setRemovingRecurring(r)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ExpenseFormDialog open={adding} onOpenChange={setAdding} />
      <ExpenseFormDialog open={!!editing} onOpenChange={(o) => !o && setEditing(undefined)} expense={editing} />
      <RecurringFormDialog open={recurringForm.open} item={recurringForm.item} onOpenChange={(o) => setRecurringForm((s) => ({ ...s, open: o }))} />
      <PostRecurringDialog item={posting} onOpenChange={(o) => !o && setPosting(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete expense ${deleting?.number || ''}?`}
        description={deleting ? `${deleting.category} ${rs(deleting.amount)} on ${fmtDate(deleting.date)}. The deletion is recorded in the activity log.` : ''}
        confirmText="Delete"
        destructive
        onConfirm={confirmDelete}
      />
      <ConfirmDialog
        open={!!removingRecurring}
        onOpenChange={(o) => !o && setRemovingRecurring(null)}
        title={`Remove the ${removingRecurring?.category || ''} reminder?`}
        description="Expenses already posted stay as they are."
        confirmText="Remove"
        destructive
        onConfirm={confirmRemoveRecurring}
      />
    </Page>
  );
}
