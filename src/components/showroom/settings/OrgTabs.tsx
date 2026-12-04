import { useState } from 'react';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom, useShowroomSync } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import { ROLE_LABEL } from '@/lib/showroom/permissions';
import { rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { Account, AccountType, Branch, Role } from '@/types/showroom';
import { ConfirmDialog } from './ConfirmDialog';

const TYPE_LABEL: Record<AccountType, string> = { cash: 'Cash', bank: 'Bank', wallet: 'Mobile wallet' };

function AccountDialog({ open, onOpenChange, account }: { open: boolean; onOpenChange: (o: boolean) => void; account?: Account }) {
  const { saveAccount, branches } = useShowroom();
  const [form, setForm] = useState<Partial<Account>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(account ? { ...account } : { type: 'bank', openingBalance: 0, isActive: true });
  }
  const set = (patch: Partial<Account>) => setForm((f) => ({ ...f, ...patch }));
  const submit = async () => {
    setBusy(true);
    try {
      await saveAccount(form);
      toast.success('Account saved');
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
          <DialogTitle>{account ? `Edit ${account.name}` : 'New account'}</DialogTitle>
          <DialogDescription>Where money is kept. Every receipt, payment and expense says which account it used.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Meezan Bank" autoFocus />
          </Field>
          <Field label="Type">
            <Select value={form.type} onValueChange={(v) => set({ type: v as AccountType })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="bank">Bank (transfers and cheques)</SelectItem>
                <SelectItem value="wallet">Mobile wallet (JazzCash, Easypaisa)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Account number / IBAN / wallet number">
            <Input value={form.details || ''} onChange={(e) => set({ details: e.target.value })} />
          </Field>
          <Field label="Opening balance (Rs)">
            <NumberInput value={form.openingBalance ?? 0} onChange={(n) => set({ openingBalance: n })} />
          </Field>
          {branches.length > 1 && (
            <Field label="Branch">
              <Select value={form.branchId || '__none__'} onValueChange={(v) => set({ branchId: v === '__none__' ? undefined : v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">All branches</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: v })} /> Active (shown when taking payments)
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

export function AccountsTab() {
  const { data, derived } = useShowroom();
  const [dialog, setDialog] = useState<{ open: boolean; account?: Account }>({ open: false });
  const list = data.accounts.filter((a) => !a.isDeleted).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  const total = list.filter((a) => a.isActive).reduce((t, a) => t + (derived.accountBalance.get(a.id) || 0), 0);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-lg">Cash, bank and wallet accounts</CardTitle>
        </div>
        <Button size="sm" onClick={() => setDialog({ open: true })}>
          <Plus className="mr-1.5 h-4 w-4" /> New account
        </Button>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Details</TableHead>
                <TableHead className="text-right">Opening</TableHead>
                <TableHead className="text-right">Balance now</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((a) => {
                const bal = derived.accountBalance.get(a.id) || 0;
                return (
                  <TableRow key={a.id} className={a.isActive ? '' : 'opacity-60'}>
                    <TableCell className="font-medium">
                      {a.name} {!a.isActive && <Badge variant="outline">Inactive</Badge>}
                    </TableCell>
                    <TableCell>{TYPE_LABEL[a.type]}</TableCell>
                    <TableCell className="text-muted-foreground">{a.details || '-'}</TableCell>
                    <TableCell className="text-right tabular-nums">{rs(a.openingBalance)}</TableCell>
                    <TableCell className={cn('text-right font-semibold tabular-nums', bal < 0 && 'text-destructive')}>{rs(bal)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDialog({ open: true, account: a })} title="Edit">
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              <TableRow>
                <TableCell colSpan={4} className="font-bold">
                  Total (active accounts)
                </TableCell>
                <TableCell className="text-right font-bold tabular-nums">{rs(total)}</TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
      <AccountDialog open={dialog.open} account={dialog.account} onOpenChange={(o) => setDialog((s) => ({ ...s, open: o }))} />
    </Card>
  );
}

function BranchDialog({ open, onOpenChange, branch }: { open: boolean; onOpenChange: (o: boolean) => void; branch?: Branch }) {
  const { saveBranch } = useShowroom();
  const [form, setForm] = useState<Partial<Branch>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(branch ? { ...branch } : { isActive: true });
  }
  const set = (patch: Partial<Branch>) => setForm((f) => ({ ...f, ...patch }));
  const submit = async () => {
    setBusy(true);
    try {
      await saveBranch(form);
      toast.success('Branch saved');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{branch ? `Edit ${branch.name}` : 'New branch'}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Name" required>
            <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </Field>
          <Field label="Address">
            <Input value={form.address || ''} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone || ''} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: v })} /> Active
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

export function BranchesTab() {
  const { data } = useShowroom();
  const { getUsers } = useAuth();
  const [dialog, setDialog] = useState<{ open: boolean; branch?: Branch }>({ open: false });
  const list = data.branches.filter((b) => !b.isDeleted);
  const users = getUsers();
  const unitsIn = (id: string) => data.units.filter((u) => !u.isDeleted && u.branchId === id && u.status === 'in_stock').length;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-lg">Branches</CardTitle>
        </div>
        <Button size="sm" onClick={() => setDialog({ open: true })}>
          <Plus className="mr-1.5 h-4 w-4" /> New branch
        </Button>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Branch</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Scooters received here (in stock)</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((b, i) => (
                <TableRow key={b.id} className={b.isActive ? '' : 'opacity-60'}>
                  <TableCell className="font-medium">
                    {b.name} {!b.isActive && <Badge variant="outline">Inactive</Badge>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{b.address || '-'}</TableCell>
                  <TableCell className="text-muted-foreground">{b.phone || '-'}</TableCell>
                  <TableCell className="text-right tabular-nums">{unitsIn(b.id)}</TableCell>
                  <TableCell className="text-right tabular-nums">{users.filter((u) => u.branchId === b.id || (!u.branchId && i === 0)).length}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDialog({ open: true, branch: b })} title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      <BranchDialog open={dialog.open} branch={dialog.branch} onOpenChange={(o) => setDialog((s) => ({ ...s, open: o }))} />
    </Card>
  );
}

const ROLE_HELP: Record<Role, string> = {
  admin: 'Everything: settings, users, branches, profit reports, editing or deleting expenses, cancelling purchase invoices.',
  manager: 'Sales, purchases, suppliers, returns, receipt reversals, stock adjustments and imports. Sees cost prices, never profit.',
  salesperson: 'Sales, bookings, customers, receiving payments and entering expenses. Sees cost prices, never profit.',
};

const ROLES: Role[] = ['admin', 'manager', 'salesperson'];

function NewUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { createUser } = useAuth();
  const { branches } = useShowroom();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', role: 'salesperson' as Role, branchId: '' });
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm({ fullName: '', email: '', password: '', role: 'salesperson', branchId: branches[0]?.id || '' });
  }
  const submit = async () => {
    if (!form.fullName.trim()) return toast.error('Enter the full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return toast.error('Enter a valid email.');
    if (form.password.length < 6) return toast.error('Password must be at least 6 characters.');
    setBusy(true);
    try {
      const ok = await createUser({ ...form, email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), branchId: form.branchId || undefined });
      if (ok) {
        toast.success(`${form.fullName} can now sign in`);
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New user</DialogTitle>
          <DialogDescription>The user signs in with this email and password.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required>
            <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoFocus />
          </Field>
          <Field label="Email" required>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Password" required hint="At least 6 characters">
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Role">
            <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">{ROLE_HELP[form.role]}</p>
          {branches.length > 0 && (
            <Field label="Branch">
              <Select value={form.branchId} onValueChange={(v) => setForm({ ...form, branchId: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            Create user
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ email, onOpenChange }: { email: string | null; onOpenChange: (o: boolean) => void }) {
  const { setUserPassword } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!email) return;
    if (password.length < 6) return toast.error('Password must be at least 6 characters.');
    setBusy(true);
    try {
      if (await setUserPassword(email, password)) {
        toast.success('Password changed');
        setPassword('');
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!email} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>New password</DialogTitle>
          <DialogDescription>{email}</DialogDescription>
        </DialogHeader>
        <Field label="Password" hint="At least 6 characters">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            Set password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UsersTab() {
  const { user, getUsers, deleteUser, setUserRole, setUserBranch } = useAuth();
  const { branches } = useShowroom();
  const { sync } = useShowroomSync();
  const [adding, setAdding] = useState(false);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const users = [...getUsers()].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.fullName.localeCompare(b.fullName));
  const isSelf = (email: string) => user?.email.toLowerCase() === email.toLowerCase();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Users</CardTitle>
            <CardDescription>
              {sync.mode === 'local'
                ? 'Saved on this device only (cloud not connected).'
                : 'Staff sign-ins. Adding and changing users needs internet and the "manage-users" Edge Function deployed in Supabase (see README).'}
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="mr-1.5 h-4 w-4" /> New user
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  {branches.length > 1 && <TableHead>Branch</TableHead>}
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.email}>
                    <TableCell className="font-medium">
                      {u.fullName} {isSelf(u.email) && <Badge variant="outline">You</Badge>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{u.email}</TableCell>
                    <TableCell>
                      <Select value={u.role} onValueChange={(v) => void setUserRole(u.email, v as Role).then((ok) => ok && toast.success('Role changed'))} disabled={isSelf(u.email)}>
                        <SelectTrigger className="h-8 w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    {branches.length > 1 && (
                      <TableCell>
                        <Select
                          value={u.branchId && branches.some((b) => b.id === u.branchId) ? u.branchId : branches[0]?.id}
                          onValueChange={(v) => void setUserBranch(u.email, v).then((ok) => ok && toast.success('Branch changed'))}
                        >
                          <SelectTrigger className="h-8 w-40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {branches.map((b) => (
                              <SelectItem key={b.id} value={b.id}>
                                {b.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    )}
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Set password" onClick={() => setPasswordFor(u.email)}>
                          <KeyRound className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          title={isSelf(u.email) ? 'You cannot delete yourself' : 'Delete user'}
                          disabled={isSelf(u.email)}
                          onClick={() => setDeleting(u.email)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4" /> What each role can do
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {ROLES.map((r) => (
            <p key={r}>
              <b>{ROLE_LABEL[r]}:</b> <span className="text-muted-foreground">{ROLE_HELP[r]}</span>
            </p>
          ))}
        </CardContent>
      </Card>
      <NewUserDialog open={adding} onOpenChange={setAdding} />
      <PasswordDialog email={passwordFor} onOpenChange={(o) => !o && setPasswordFor(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting || ''}?`}
        description="The user can no longer sign in. Sales they made keep their name."
        confirmText="Delete user"
        destructive
        onConfirm={async () => {
          if (deleting && (await deleteUser(deleting))) toast.success('User deleted');
        }}
      />
    </div>
  );
}
