import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, History, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useShowroom } from '@/contexts/useShowroom';
import { EmptyState, Page, PageHeader } from '@/components/showroom/common';
import { DateRangeFilter } from '@/components/showroom/expenses/DateRangeFilter';
import { inRange, rangeFor, type DateRange } from '@/components/showroom/expenses/dateRange';
import { dayOf, fmtDateTime } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { AuditEntry } from '@/types/showroom';

const ALL = '__all__';
const PAGE = 200;

const ENTITY_LABEL: Record<string, string> = {
  sales: 'Sales',
  payments: 'Receipts',
  purchase_invoices: 'Purchases',
  purchase_returns: 'Purchase returns',
  units: 'Scooters',
  models: 'Models',
  parts: 'Parts',
  customers: 'Customers',
  suppliers: 'Suppliers',
  expenses: 'Expenses',
  recurring_expenses: 'Recurring expenses',
  registrations: 'Registrations',
  branches: 'Branches',
  accounts: 'Accounts',
  settings: 'Settings',
};

const ACTION_TONE: Record<string, string> = {
  create: 'border-success/30 bg-success/15 text-success',
  update: 'border-primary/30 bg-primary/10 text-primary',
  delete: 'border-destructive/30 bg-destructive/10 text-destructive',
  reverse: 'border-destructive/30 bg-destructive/10 text-destructive',
  cancel: 'border-destructive/30 bg-destructive/10 text-destructive',
  return: 'border-warning/30 bg-warning/15 text-warning',
  deliver: 'border-primary/30 bg-primary/10 text-primary',
  import: 'border-primary/30 bg-primary/10 text-primary',
  adjust: 'border-warning/30 bg-warning/15 text-warning',
};

const SKIP_FIELDS = new Set(['updatedAt', 'createdAt', 'id']);

function show(v: unknown): string {
  if (v === undefined || v === null || v === '') return '-';
  if (typeof v === 'string') return v.length > 140 && v.startsWith('data:') ? '(image)' : v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = JSON.stringify(v);
  return s.length > 200 ? `${s.slice(0, 200)}...` : s;
}

/** Field-by-field difference between the record before and after the change. */
function diff(before: unknown, after: unknown): Array<{ field: string; old: string; next: string }> {
  const b = (before && typeof before === 'object' ? before : {}) as Record<string, unknown>;
  const a = (after && typeof after === 'object' ? after : {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !SKIP_FIELDS.has(k));
  const rows: Array<{ field: string; old: string; next: string }> = [];
  for (const k of keys) {
    if (JSON.stringify(b[k]) === JSON.stringify(a[k])) continue;
    rows.push({ field: k, old: before === undefined ? '' : show(b[k]), next: after === undefined ? '' : show(a[k]) });
  }
  return rows;
}

function Details({ entry }: { entry: AuditEntry }) {
  const rows = diff(entry.before, entry.after);
  if (!rows.length) return <p className="text-sm text-muted-foreground">No field details were recorded for this entry.</p>;
  const hasOld = entry.before !== undefined;
  const hasNew = entry.after !== undefined;
  return (
    <div className="overflow-x-auto rounded-md border bg-background">
      <table className="w-full text-xs">
        <thead className="bg-muted">
          <tr>
            <th className="px-2 py-1 text-left">Field</th>
            {hasOld && <th className="px-2 py-1 text-left">{hasNew ? 'Before' : 'Value'}</th>}
            {hasNew && <th className="px-2 py-1 text-left">{hasOld ? 'After' : 'Value'}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} className="border-t align-top">
              <td className="whitespace-nowrap px-2 py-1 font-medium">{r.field}</td>
              {hasOld && <td className={cn('break-all px-2 py-1', hasNew && 'text-destructive')}>{r.old}</td>}
              {hasNew && <td className={cn('break-all px-2 py-1', hasOld && 'text-success')}>{r.next}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ActivityLog() {
  const { data } = useShowroom();
  const [q, setQ] = useState('');
  const [user, setUser] = useState(ALL);
  const [entity, setEntity] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [range, setRange] = useState<DateRange>(() => rangeFor('all'));
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const log = useMemo(() => [...data.audit_log].sort((a, b) => b.at.localeCompare(a.at)), [data.audit_log]);
  const users = useMemo(() => [...new Set(log.map((e) => e.userName))].sort(), [log]);
  const entities = useMemo(() => [...new Set(log.map((e) => e.entity))].sort(), [log]);
  const actions = useMemo(() => [...new Set(log.map((e) => e.action))].sort(), [log]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return log
      .filter((e) => user === ALL || e.userName === user)
      .filter((e) => entity === ALL || e.entity === entity)
      .filter((e) => action === ALL || e.action === action)
      .filter((e) => inRange(dayOf(e.at), range))
      .filter((e) => !t || e.summary.toLowerCase().includes(t) || e.recordId.toLowerCase().includes(t) || e.userName.toLowerCase().includes(t));
  }, [log, user, entity, action, range, q]);

  const select = (value: string, onChange: (v: string) => void, options: string[], allLabel: string, label = (s: string) => s) => (
    <Select value={value} onValueChange={(v) => { onChange(v); setLimit(PAGE); }}>
      <SelectTrigger className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {label(o)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Page>
      <PageHeader
        title="Activity log"
        icon={<History className="h-5 w-5" />}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search summary, number, user..." className="pl-9" />
        </div>
        {select(user, setUser, users, 'All users')}
        {select(entity, setEntity, entities, 'All records', (s) => ENTITY_LABEL[s] || s)}
        {select(action, setAction, actions, 'All actions')}
        <DateRangeFilter value={range} onChange={(r) => { setRange(r); setLimit(PAGE); }} />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<History className="h-8 w-8" />} title="Nothing recorded for these filters" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Time</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Record</TableHead>
                  <TableHead>Summary</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, limit).map((e) => {
                  const expanded = open === e.id;
                  return (
                    <Fragment key={e.id}>
                      <TableRow className="cursor-pointer" onClick={() => setOpen(expanded ? null : e.id)}>
                        <TableCell>{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{fmtDateTime(e.at)}</TableCell>
                        <TableCell className="whitespace-nowrap">{e.userName}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={cn('capitalize', ACTION_TONE[e.action])}>
                            {e.action}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{ENTITY_LABEL[e.entity] || e.entity}</TableCell>
                        <TableCell className="min-w-[260px]">{e.summary}</TableCell>
                      </TableRow>
                      {expanded && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell />
                          <TableCell colSpan={5}>
                            <Details entry={e} />
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Showing {Math.min(limit, rows.length)} of {rows.length}
            </span>
            {rows.length > limit && (
              <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                Show more
              </Button>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
