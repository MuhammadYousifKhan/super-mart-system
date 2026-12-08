import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Download, Edit, Plus, Printer, Trash2 } from 'lucide-react';
import { useStore } from '@/contexts/useStore';
import { useAuth } from '@/contexts/useAuth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ExpenseDialog } from '@/components/expenses/ExpenseDialog';
import { PayStaffDialog } from '@/components/expenses/PayStaffDialog';
import { formatPKR } from '@/pages/Analytics';
import { PRESET_OPTIONS, fmtDay, periodLabel, presetRange, type Preset } from '@/lib/datePresets';
import { inRange, type DateRange } from '@/lib/reports';
import { PAY_KIND_LABELS, expenseSearchText, monthLabel, paymentMethodLabel } from '@/lib/expenses';
import { downloadCsv, printReport, type ReportColumn } from '@/lib/reportExport';
import { round2 } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import type { Expense } from '@/types/pos';

/** The Expenses tab: every expense in a period, with filters, totals by category, and add/edit/delete. */
export function ExpensesList() {
  const { expenses, expenseCategories, staff, settings, deleteExpense } = useStore();
  const { user, isAdmin } = useAuth();

  const [preset, setPreset] = useState<Preset>('thisMonth');
  const [custom, setCustom] = useState<DateRange>(() => presetRange('thisMonth'));
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [editingPayment, setEditingPayment] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const range = preset === 'custom' ? custom : presetRange(preset);
  const period = periodLabel(range);

  const categoryName = useMemo(() => {
    const names = new Map(expenseCategories.map((c) => [c.id, c.name]));
    return (id: string) => names.get(id) || 'Deleted category';
  }, [expenseCategories]);
  const staffName = (e: Expense) => (e.staffId ? staff.find((s) => s.id === e.staffId)?.name : undefined) ?? e.staffName;

  // Cashier and front desk see only what they added themselves.
  const visible = useMemo(
    () => (isAdmin ? expenses : expenses.filter((e) => e.createdById && e.createdById === user?.id)),
    [expenses, isAdmin, user?.id]
  );
  const inPeriodAndSearch = useMemo(
    () =>
      visible.filter(
        (e) => inRange(e.date, range) && matchesSearch(search, expenseSearchText(e, categoryName(e.categoryId), staffName(e)))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, range.from, range.to, search, categoryName, staff]
  );
  const shown = useMemo(
    () =>
      inPeriodAndSearch
        .filter((e) => !categoryFilter || e.categoryId === categoryFilter)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [inPeriodAndSearch, categoryFilter]
  );
  const total = round2(shown.reduce((s, e) => s + e.amount, 0));

  // Spending per category in the period (search applied, category filter not), biggest first.
  const byCategory = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>();
    for (const e of inPeriodAndSearch) {
      const t = totals.get(e.categoryId) || { amount: 0, count: 0 };
      t.amount += e.amount;
      t.count += 1;
      totals.set(e.categoryId, t);
    }
    return [...totals.entries()]
      .map(([id, t]) => ({ id, name: categoryName(id), amount: round2(t.amount), count: t.count }))
      .sort((a, b) => b.amount - a.amount);
  }, [inPeriodAndSearch, categoryName]);

  const categoryOptions = useMemo(
    () => [...expenseCategories].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name })),
    [expenseCategories]
  );

  const columns: ReportColumn<Expense>[] = [
    { header: 'Date', value: (e) => e.date, format: 'date' },
    { header: 'Category', value: (e) => categoryName(e.categoryId) },
    { header: 'Details', value: (e) => e.description },
    { header: 'Staff', value: (e) => staffName(e) || '' },
    { header: 'Paid by', value: (e) => paymentMethodLabel(e.paymentMethod) },
    { header: 'Amount', value: (e) => e.amount, format: 'money' },
    { header: 'Added by', value: (e) => e.createdByName || '' },
  ];
  const footer = ['Total', '', `${shown.length} expense${shown.length === 1 ? '' : 's'}`, '', '', total, ''];
  const subtitle = [
    period,
    categoryFilter ? `Category: ${categoryName(categoryFilter)}` : '',
    search.trim() ? `Search: "${search.trim()}"` : '',
  ]
    .filter(Boolean)
    .join(' - ');

  const openEdit = (e: Expense) => (e.staffId ? setEditingPayment(e) : setEditing(e));

  const confirmDelete = () => {
    if (!deleting) return;
    if (deleteExpense(deleting.id)) toast.success('Expense deleted');
    setDeleting(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Period</Label>
          <Select
            value={preset}
            onValueChange={(v) => {
              const p = v as Preset;
              if (p === 'custom') setCustom(range);
              setPreset(p);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESET_OPTIONS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {preset === 'custom' && (
          <>
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <Input
                type="date"
                className="w-40"
                value={custom.from}
                max={custom.to || undefined}
                onChange={(e) => setCustom({ ...custom, from: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <Input
                type="date"
                className="w-40"
                value={custom.to}
                min={custom.from || undefined}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
              />
            </div>
          </>
        )}
        <div className="space-y-1">
          <Label className="text-xs">Category</Label>
          <SearchableSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryOptions}
            noneLabel="All categories"
            placeholder="All categories"
            searchPlaceholder="Search categories..."
            className="w-52"
          />
        </div>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search details, staff, amount..."
          className="w-full sm:w-72"
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={shown.length === 0}
            onClick={() => downloadCsv(`expenses-${range.from}-to-${range.to}`, columns, shown, footer)}
          >
            <Download className="w-4 h-4 mr-1.5" />
            Excel (CSV)
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={shown.length === 0}
            onClick={() =>
              printReport({
                title: 'Expenses',
                storeName: settings.storeName,
                subtitle,
                summary: [
                  ['Total', formatPKR(total)],
                  ['Expenses', String(shown.length)],
                ],
                columns,
                rows: shown,
                footer,
              })
            }
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" />
            Add Expense
          </Button>
        </div>
      </div>

      {!isAdmin && (
        <p className="text-xs text-muted-foreground">
          You see the expenses you added. Only an admin can change or delete an expense.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{categoryFilter ? categoryName(categoryFilter) : 'Total spent'}</p>
            <p className="mt-1 text-2xl font-bold">{formatPKR(total)}</p>
            <p className="text-xs text-muted-foreground">
              {shown.length} expense{shown.length === 1 ? '' : 's'} · {period || 'choose valid dates'}
            </p>
          </CardContent>
        </Card>
        {byCategory.slice(0, 3).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryFilter(categoryFilter === c.id ? '' : c.id)}
            className={cn(
              'rounded-lg border bg-card p-4 text-left transition-colors hover:bg-muted/50',
              categoryFilter === c.id && 'border-primary ring-1 ring-primary'
            )}
            title={categoryFilter === c.id ? 'Show all categories' : `Show only ${c.name}`}
          >
            <p className="truncate text-xs text-muted-foreground">{c.name}</p>
            <p className="mt-1 text-xl font-bold">{formatPKR(c.amount)}</p>
            <p className="text-xs text-muted-foreground">
              {c.count} expense{c.count === 1 ? '' : 's'}
            </p>
          </button>
        ))}
      </div>
      {byCategory.length > 3 && (
        <div className="flex flex-wrap gap-2">
          {byCategory.slice(3).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === c.id ? '' : c.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs hover:bg-muted/50',
                categoryFilter === c.id && 'border-primary bg-primary/10'
              )}
            >
              {c.name}: <span className="font-medium">{formatPKR(c.amount)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="max-h-[560px] overflow-auto rounded-md border bg-card">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted">
            <TableRow>
              <TableHead className="whitespace-nowrap">Date</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Staff</TableHead>
              <TableHead>Paid by</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Added by</TableHead>
              {isAdmin && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 8 : 7} className="py-10 text-center text-muted-foreground">
                  {visible.length === 0
                    ? 'No expenses yet. Add the first one with "Add Expense".'
                    : 'No expenses match these filters.'}
                </TableCell>
              </TableRow>
            ) : (
              shown.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{fmtDay(e.date)}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{categoryName(e.categoryId)}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[280px]">
                    <span className="line-clamp-2">{e.description}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {staffName(e) ? (
                      <span>
                        {staffName(e)}
                        {e.payKind && (
                          <span className="block text-[11px] text-muted-foreground">
                            {PAY_KIND_LABELS[e.payKind]}
                            {e.salaryMonth ? ` · ${monthLabel(e.salaryMonth)}` : ''}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{paymentMethodLabel(e.paymentMethod)}</TableCell>
                  <TableCell className="text-right font-medium whitespace-nowrap">{formatPKR(e.amount)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{e.createdByName || '-'}</TableCell>
                  {isAdmin && (
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(e)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Delete" onClick={() => setDeleting(e)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
          {shown.length > 0 && (
            <TableFooter className="sticky bottom-0 bg-muted">
              <TableRow>
                <TableCell colSpan={5} className="font-bold">
                  Total ({shown.length})
                </TableCell>
                <TableCell className="text-right font-bold whitespace-nowrap">{formatPKR(total)}</TableCell>
                <TableCell colSpan={isAdmin ? 2 : 1} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <ExpenseDialog open={addOpen} onOpenChange={setAddOpen} defaultCategoryId={categoryFilter || undefined} />
      <ExpenseDialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)} expense={editing} />
      <PayStaffDialog open={!!editingPayment} onOpenChange={(open) => !open && setEditingPayment(null)} payment={editingPayment} />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete expense</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && (
                <>
                  Delete {formatPKR(deleting.amount)} ({categoryName(deleting.categoryId)}
                  {deleting.description ? `: ${deleting.description}` : ''}) from {fmtDay(deleting.date)}? This cannot be undone.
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
    </div>
  );
}
