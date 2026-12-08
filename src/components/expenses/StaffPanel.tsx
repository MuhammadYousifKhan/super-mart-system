import { useState } from 'react';
import { toast } from 'sonner';
import { Edit, HandCoins, History, Trash2, UserPlus } from 'lucide-react';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { StaffDialog } from '@/components/expenses/StaffDialog';
import { PayStaffDialog } from '@/components/expenses/PayStaffDialog';
import { StaffHistoryDialog } from '@/components/expenses/SalariesPanel';
import { formatPKR } from '@/pages/Analytics';
import { fmtDay } from '@/lib/datePresets';
import type { Staff } from '@/types/pos';

/** Staff tab: the staff list with add, edit, delete, and an active switch. */
export function StaffPanel() {
  const { staff, expenses, updateStaff, deleteStaff } = useStore();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{ member?: Staff } | null>(null);
  const [payFor, setPayFor] = useState<Staff | null>(null);
  const [historyFor, setHistoryFor] = useState<Staff | null>(null);
  const [deleting, setDeleting] = useState<Staff | null>(null);

  const shown = staff
    .filter((s) =>
      matchesSearch(
        search,
        s.name,
        s.designation,
        s.phone,
        s.cnic,
        s.notes,
        s.payType === 'monthly' ? 'monthly salary' : 'daily wage',
        s.isActive ? 'working' : 'left'
      )
    )
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));

  const paymentsOf = (id: string) => expenses.filter((e) => e.staffId === id).length;
  const deletingPayments = deleting ? paymentsOf(deleting.id) : 0;

  const confirmDelete = () => {
    if (!deleting) return;
    if (deleteStaff(deleting.id)) toast.success(`${deleting.name} removed`);
    setDeleting(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name, phone, CNIC, designation..."
          className="w-full sm:w-80"
          resultCount={{ shown: shown.length, total: staff.length }}
        />
        <span className="text-sm text-muted-foreground">
          {staff.filter((s) => s.isActive).length} working · {staff.filter((s) => s.payType === 'monthly' && s.isActive).length} monthly ·{' '}
          {staff.filter((s) => s.payType === 'daily' && s.isActive).length} daily wage
        </span>
        <Button className="ml-auto" onClick={() => setDialog({})}>
          <UserPlus className="mr-1.5 h-4 w-4" />
          Add Staff
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>CNIC</TableHead>
              <TableHead>Paid by</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>Working</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  {staff.length === 0 ? 'No staff yet. Add your first staff member.' : 'No staff member matches this search.'}
                </TableCell>
              </TableRow>
            ) : (
              shown.map((s) => (
                <TableRow key={s.id} className={s.isActive ? '' : 'opacity-60'}>
                  <TableCell>
                    <p className="font-medium">{s.name}</p>
                    {s.designation && <p className="text-xs text-muted-foreground">{s.designation}</p>}
                    {s.notes && <p className="text-[11px] text-muted-foreground line-clamp-1">{s.notes}</p>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{s.phone || '-'}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{s.cnic || '-'}</TableCell>
                  <TableCell>
                    <Badge variant={s.payType === 'monthly' ? 'secondary' : 'outline'}>
                      {s.payType === 'monthly' ? 'Monthly salary' : 'Daily wage'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {formatPKR(s.payRate)}
                    <span className="text-xs text-muted-foreground">{s.payType === 'monthly' ? '/month' : '/day'}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{s.joiningDate ? fmtDay(s.joiningDate) : '-'}</TableCell>
                  <TableCell>
                    <Switch
                      checked={s.isActive}
                      onCheckedChange={(v) => {
                        if (updateStaff(s.id, { isActive: v })) toast.success(v ? `${s.name} marked as working` : `${s.name} marked as left`);
                      }}
                      title={s.isActive ? 'Working: turn off when they leave' : 'Left: turn on if they are back'}
                    />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon" title="Pay" onClick={() => setPayFor(s)}>
                      <HandCoins className="h-4 w-4 text-primary" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Payment history" onClick={() => setHistoryFor(s)}>
                      <History className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => setDialog({ member: s })}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Delete" onClick={() => setDeleting(s)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <StaffDialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)} member={dialog?.member} />
      <PayStaffDialog open={!!payFor} onOpenChange={(open) => !open && setPayFor(null)} staffId={payFor?.id} />
      <StaffHistoryDialog member={historyFor} onOpenChange={(open) => !open && setHistoryFor(null)} />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {deletingPayments > 0 ? (
                  <p>
                    Their {deletingPayments === 1 ? 'past payment stays' : `${deletingPayments} past payments stay`} in Expenses with their name, but
                    will no longer show under Salaries.
                  </p>
                ) : (
                  <p>They have no payments recorded.</p>
                )}
                <p>If they have only left the shop, turning off "Working" keeps everything and hides them from the salary list.</p>
              </div>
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
