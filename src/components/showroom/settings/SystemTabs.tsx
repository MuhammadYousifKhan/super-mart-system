import { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, CloudOff, Database, Download, Loader2, RefreshCw, Save, Sparkles, Trash2, Upload } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom, useShowroomSync } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import { ROLE_LABEL } from '@/lib/showroom/permissions';
import { cmpText, fmtDateTime, todayStr } from '@/lib/showroom/format';
import type { OutboxItem } from '@/data/localDb';
import type { MessagingSettings } from '@/types/showroom';
import { ConfirmDialog } from './ConfirmDialog';

const PLACEHOLDERS = ['{name}', '{amount}', '{seq}', '{date}', '{model}', '{store}', '{receipt}', '{balance}'];

/** WhatsApp / SMS settings. Sending is switched on later; the screens and buttons work now. */
export function MessagingTab() {
  const { settings, updateSettings, data, derived } = useShowroom();
  const [m, setM] = useState<MessagingSettings>({ ...settings.messaging });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<MessagingSettings>) => setM((x) => ({ ...x, ...patch }));
  const save = async () => {
    setBusy(true);
    try {
      await updateSettings({ messaging: { ...m, daysBefore: Math.max(0, Math.floor(m.daysBefore || 0)) } });
      toast.success('Messaging settings saved');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const log = [...data.messages].filter((x) => !x.isDeleted).sort((a, b) => cmpText(b.createdAt, a.createdAt)).slice(0, 200);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            WhatsApp and SMS reminders <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning">Automatic sending: switched on later</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={m.whatsappEnabled} onCheckedChange={(v) => set({ whatsappEnabled: v })} /> WhatsApp reminders
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={m.smsEnabled} onCheckedChange={(v) => set({ smsEnabled: v })} /> SMS reminders
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Provider">
              <Input value={m.provider} onChange={(e) => set({ provider: e.target.value })} />
            </Field>
            <Field label="Sender ID / number">
              <Input value={m.senderId} onChange={(e) => set({ senderId: e.target.value })} />
            </Field>
            <Field label="API key">
              <Input type="password" value={m.apiKey} onChange={(e) => set({ apiKey: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Remind days before due date">
              <NumberInput value={m.daysBefore} onChange={(n) => set({ daysBefore: n })} min={0} step={1} />
            </Field>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <Field label="Reminder before due date">
              <Textarea rows={4} value={m.reminderTemplate} onChange={(e) => set({ reminderTemplate: e.target.value })} />
            </Field>
            <Field label="Overdue reminder">
              <Textarea rows={4} value={m.overdueTemplate} onChange={(e) => set({ overdueTemplate: e.target.value })} />
            </Field>
            <Field label="Payment receipt">
              <Textarea rows={4} value={m.receiptTemplate} onChange={(e) => set({ receiptTemplate: e.target.value })} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            Placeholders: {PLACEHOLDERS.join(' ')} are replaced with the customer name, amount, installment number, due date, scooter model,
            showroom name, receipt number and remaining balance.
          </p>
          <div className="flex justify-end">
            <Button onClick={() => void save()} disabled={busy}>
              <Save className="mr-1.5 h-4 w-4" /> Save
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Message log</CardTitle>
        </CardHeader>
        <CardContent>
          {log.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet.</p>
          ) : (
            <div className="max-h-96 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>To</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {log.map((x) => (
                    <TableRow key={x.id}>
                      <TableCell className="whitespace-nowrap text-sm">{fmtDateTime(x.createdAt)}</TableCell>
                      <TableCell className="capitalize">{x.channel === 'sms' ? 'SMS' : 'WhatsApp'}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {x.customerId ? derived.customerById.get(x.customerId)?.name || x.recipient : x.recipient}
                        <div className="text-xs text-muted-foreground">{x.recipient}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {x.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md truncate text-sm text-muted-foreground" title={x.text}>
                        {x.text}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{x.userName}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function downloadText(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cloud sync, failed changes, backup and restore, sample data. */
export function DataTab() {
  const { sync, syncNow } = useShowroomSync();
  const { failedChanges, retryFailedChanges, discardFailedChange, exportBackup, restoreBackup, loadDemoData, eraseLocalData, data } = useShowroom();
  const [failed, setFailed] = useState<OutboxItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [discard, setDiscard] = useState<OutboxItem | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseText, setEraseText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadFailed = useCallback(async () => setFailed(await failedChanges()), [failedChanges]);
  useEffect(() => {
    void loadFailed();
  }, [loadFailed, sync.failed]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const counts: Array<[string, number]> = [
    ['Scooters', data.units.filter((u) => !u.isDeleted).length],
    ['Models', data.models.filter((m) => !m.isDeleted).length],
    ['Sales', data.sales.filter((s) => !s.isDeleted).length],
    ['Receipts', data.payments.length],
    ['Customers', data.customers.filter((c) => !c.isDeleted).length],
    ['Expenses', data.expenses.filter((e) => !e.isDeleted).length],
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            {sync.mode === 'cloud' ? <Cloud className="h-5 w-5 text-primary" /> : <CloudOff className="h-5 w-5 text-muted-foreground" />}
            {sync.mode === 'cloud' ? 'Cloud database (Supabase)' : 'Saved on this device only'}
          </CardTitle>
          <CardDescription>
            {sync.mode === 'cloud'
              ? 'Every change is saved on this device first and uploaded automatically, so the app keeps working without internet. Other PCs, tablets and phones get the changes live.'
              : 'The cloud is not connected (no Supabase URL in the .env file). Data stays in this browser / PC: download a backup regularly.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sync.mode === 'cloud' && (
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">Database</div>
                <div className="font-medium">
                  {sync.server === 'ready' ? 'Ready' : sync.server === 'needs-setup' ? 'Run SHOWROOM_SETUP.sql' : sync.server === 'checking' ? 'Checking...' : 'Not reachable'}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">Connection</div>
                <div className="font-medium">{!sync.online ? 'Offline' : sync.live ? 'Live with other devices' : 'Online'}</div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">Waiting to upload</div>
                <div className="font-medium">
                  {sync.pending} change{sync.pending === 1 ? '' : 's'}
                  {sync.failed ? `, ${sync.failed} refused` : ''}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">Last sync</div>
                <div className="font-medium">{sync.lastSyncedAt ? formatDistanceToNow(new Date(sync.lastSyncedAt), { addSuffix: true }) : 'Not yet'}</div>
              </div>
            </div>
          )}
          {sync.lastError && <p className="text-sm text-destructive">Last error: {sync.lastError}</p>}
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            {counts.map(([k, v]) => (
              <Badge key={k} variant="secondary" className="font-normal">
                {k}: {v}
              </Badge>
            ))}
          </div>
          {sync.mode === 'cloud' && (
            <Button variant="outline" onClick={() => void run('sync', syncNow)} disabled={!!busy}>
              {busy === 'sync' || sync.syncing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1.5 h-4 w-4" />} Sync now
            </Button>
          )}
        </CardContent>
      </Card>

      {sync.mode === 'cloud' && failed.length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="text-base text-destructive">Changes the cloud refused</CardTitle>
            </div>
            <Button variant="outline" size="sm" onClick={() => void run('retry', async () => { await retryFailedChanges(); await loadFailed(); })} disabled={!!busy}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Retry all
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Saved</TableHead>
                    <TableHead>Table</TableHead>
                    <TableHead>Record</TableHead>
                    <TableHead>Error</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {failed.map((f) => (
                    <TableRow key={f.seq}>
                      <TableCell className="whitespace-nowrap text-sm">{fmtDateTime(f.createdAt)}</TableCell>
                      <TableCell>{f.table}</TableCell>
                      <TableCell className="max-w-[220px] truncate font-mono text-xs">
                        {String(f.row.number || f.row.receiptNo || f.row.chassisNo || f.row.name || f.rowId)}
                      </TableCell>
                      <TableCell className="max-w-md text-sm text-destructive">{f.lastError}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDiscard(f)}>
                          Discard
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Database className="h-4 w-4" /> Backup and restore
          </CardTitle>
          <CardDescription>
            {sync.mode === 'cloud' ? 'All data and photos. Supabase also keeps daily backups.' : 'All data and photos. Keep a copy off this PC.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() =>
              void run('backup', async () => {
                downloadText(`showroom-backup-${todayStr()}.json`, await exportBackup());
                toast.success('Backup downloaded');
              })
            }
          >
            {busy === 'backup' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />} Download backup
          </Button>
          <Button variant="outline" disabled={!!busy} onClick={() => fileRef.current?.click()}>
            <Upload className="mr-1.5 h-4 w-4" /> Restore backup
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              setRestoreFile(e.target.files?.[0] || null);
              e.target.value = '';
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4" /> Sample data
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!!busy} onClick={() => setDemoOpen(true)}>
            {busy === 'demo' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />} Load sample data
          </Button>
          {sync.mode === 'local' && (
            <Button variant="outline" className="text-destructive" disabled={!!busy} onClick={() => { setEraseText(''); setEraseOpen(true); }}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Erase data on this device
            </Button>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!discard}
        onOpenChange={(o) => !o && setDiscard(null)}
        title="Discard this change?"
        description="It will not reach the cloud. The cloud's copy of this record is downloaded at the next sync."
        confirmText="Discard"
        destructive
        onConfirm={() =>
          run('discard', async () => {
            if (discard?.seq !== undefined) await discardFailedChange(discard.seq);
            await loadFailed();
            await syncNow();
          })
        }
      />
      <ConfirmDialog
        open={!!restoreFile}
        onOpenChange={(o) => !o && setRestoreFile(null)}
        title="Restore this backup?"
        description={`${restoreFile?.name || ''}: records in the backup are added back or replace the same records here${sync.mode === 'cloud' ? ' and in the cloud' : ''}. Records made after the backup are kept.`}
        confirmText="Restore"
        onConfirm={() =>
          run('restore', async () => {
            if (!restoreFile) return;
            const n = await restoreBackup(await restoreFile.text());
            toast.success(`Restored ${n} records`);
          })
        }
      />
      <ConfirmDialog
        open={demoOpen}
        onOpenChange={setDemoOpen}
        title="Load sample data?"
        description="Adds DemoRide practice stock, customers, sales and expenses. Do not load it into your real showroom data."
        confirmText="Load sample data"
        onConfirm={() =>
          run('demo', async () => {
            await loadDemoData();
            toast.success('Sample data loaded');
          })
        }
      />
      <ConfirmDialog
        open={eraseOpen}
        onOpenChange={setEraseOpen}
        title="Erase all data on this device?"
        description="Every scooter, sale, receipt, customer and expense saved in this browser is deleted. This cannot be undone. Download a backup first."
        confirmText="Erase everything"
        destructive
        disabled={eraseText !== 'ERASE'}
        onConfirm={() =>
          run('erase', async () => {
            await eraseLocalData();
            toast.success('Data on this device erased');
          })
        }
      >
        <Field label='Type ERASE to confirm'>
          <Input value={eraseText} onChange={(e) => setEraseText(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

/** Own name and password (every role). */
export function MyAccountTab() {
  const { user, updateCredentials, canChangeEmail } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const saveName = async () => {
    if (!fullName.trim()) return toast.error('Enter your name.');
    setBusy(true);
    try {
      if (await updateCredentials(user.email, { fullName: fullName.trim() })) {
        toast.success(canChangeEmail ? 'Name saved. It shows after you sign in again.' : 'Name saved');
      }
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async () => {
    if (next.length < 6) return toast.error('The new password must be at least 6 characters.');
    if (next !== confirm) return toast.error('The two new passwords do not match.');
    setBusy(true);
    try {
      if (await updateCredentials(user.email, { password: next }, current)) {
        toast.success('Password changed');
        setCurrent('');
        setNext('');
        setConfirm('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">My account</CardTitle>
          <CardDescription>
            {user.email} · {ROLE_LABEL[user.role]}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label="Full name">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Button onClick={() => void saveName()} disabled={busy || fullName.trim() === user.fullName}>
            <Save className="mr-1.5 h-4 w-4" /> Save name
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Change password</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label="Current password">
            <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          </Field>
          <Field label="New password" hint="At least 6 characters">
            <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="New password again">
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button onClick={() => void savePassword()} disabled={busy || !current || !next}>
            Change password
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
