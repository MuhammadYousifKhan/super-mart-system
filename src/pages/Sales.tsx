import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, Plus, ReceiptText, Search, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ALL_BRANCHES, BranchSelect, EmptyState, Page, PageHeader, SaleStatusBadge, StatTile, inBranch } from '@/components/showroom/common';
import { useShowroom } from '@/contexts/useShowroom';
import { useAuth } from '@/contexts/useAuth';
import { PAYMENT_MODE_LABEL, isDelivered, revenueDate, daysOf } from '@/lib/showroom/derive';
import { cmpText, dayOf, fmtDate, normSerial, parseDay, rs, todayStr } from '@/lib/showroom/format';
import type { Sale } from '@/types/showroom';

type Tab = 'all' | 'booked' | 'due' | 'paid' | 'closed';
type Preset = 'today' | '7d' | 'month' | 'all' | 'custom';

function presetRange(p: Preset): { from: string; to: string } {
  const today = todayStr();
  if (p === 'today') return { from: today, to: today };
  if (p === '7d') {
    const d = parseDay(today);
    d.setDate(d.getDate() - 6);
    return { from: todayStr(d), to: today };
  }
  if (p === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: '', to: '' };
}

const PAGE_SIZE = 200;

export default function Sales() {
  const { data, derived, branchId } = useShowroom();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [preset, setPreset] = useState<Preset>('month');
  const [range, setRange] = useState(() => presetRange('month'));
  const [branch, setBranch] = useState(ALL_BRANCHES);
  const [salesperson, setSalesperson] = useState('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // A branch that no longer exists falls back to the user's own branch.
  const effectiveBranch = branch === ALL_BRANCHES || derived.branchById.has(branch) ? branch : branchId;

  const sales = useMemo(() => data.sales.filter((s) => !s.isDeleted), [data.sales]);
  const salespeople = useMemo(() => [...new Set(sales.map((s) => s.salespersonName).filter(Boolean))].sort(), [sales]);

  const inRange = (day: string) => (!range.from || day >= range.from) && (!range.to || day <= range.to);
  const saleDay = (s: Sale) => dayOf(s.status === 'booked' || s.status === 'cancelled' ? s.date : revenueDate(s));

  const base = useMemo(
    () =>
      sales.filter(
        (s) =>
          inBranch(s.branchId, effectiveBranch) &&
          (salesperson === 'all' || s.salespersonName === salesperson) &&
          inRange(saleDay(s))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sales, effectiveBranch, salesperson, range.from, range.to]
  );

  const query = q.trim().toLowerCase();
  const serial = normSerial(q);
  const matchesQuery = (s: Sale) => {
    if (!query) return true;
    if (s.number.toLowerCase().includes(query)) return true;
    const c = derived.customerById.get(s.customerId);
    if (c && (c.name.toLowerCase().includes(query) || c.phone?.replace(/\D/g, '').includes(query.replace(/\D/g, '') || '~') || c.cnic?.includes(query))) return true;
    return s.lines.some((l) => {
      const u = l.unitId ? derived.unitById.get(l.unitId) : undefined;
      return !!u && (u.chassisNo.includes(serial) || u.motorNo.includes(serial));
    });
  };

  const rows = useMemo(() => {
    const list = base.filter((s) => {
      const st = derived.saleFin.get(s.id)?.status || s.status;
      if (tab === 'booked' && st !== 'booked') return false;
      if (tab === 'due' && st !== 'open') return false;
      if (tab === 'paid' && st !== 'paid') return false;
      if (tab === 'closed' && st !== 'returned' && st !== 'cancelled') return false;
      return matchesQuery(s);
    });
    return list.sort((a, b) => cmpText(saleDay(b), saleDay(a)) || cmpText(b.number, a.number));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, tab, query, derived]);

  // Summary over the date range, branch and salesperson (not the tab or search).
  const summary = useMemo(() => {
    const delivered = base.filter((s) => isDelivered(s) && s.status !== 'returned');
    const value = delivered.reduce((t, s) => t + s.total, 0);
    // Receipts of the chosen days only, from the by-day index.
    const received = daysOf(derived.paymentsByDay, range.from || undefined, range.to || undefined)
      .flat()
      .filter(
        (p) =>
          p.partyType === 'customer' &&
          p.direction === 'in' &&
          !p.reversalOfId &&
          !derived.reversedIds.has(p.id) &&
          p.kind !== 'trade_in' &&
          p.kind !== 'credit_applied' &&
          inBranch(p.branchId, effectiveBranch) &&
          (salesperson === 'all' || p.userName === salesperson)
      )
      .reduce((t, p) => t + p.amount, 0);
    const outstanding = sales
      .filter((s) => inBranch(s.branchId, effectiveBranch) && (salesperson === 'all' || s.salespersonName === salesperson))
      .reduce((t, s) => t + (s.status === 'booked' ? 0 : derived.saleFin.get(s.id)?.balance || 0), 0);
    const bookings = sales.filter((s) => s.status === 'booked' && inBranch(s.branchId, effectiveBranch));
    return { count: delivered.length, value, received, outstanding, bookings: bookings.length, bookingValue: bookings.reduce((t, s) => t + s.total, 0) };
  }, [base, derived, sales, effectiveBranch, salesperson, range.from, range.to]);

  const setPresetRange = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p));
  };

  return (
    <Page>
      <PageHeader
        title="Sales & bookings"
        icon={<ReceiptText className="h-5 w-5" />}
        actions={
          can.sell && (
            <>
              <Button variant="outline" asChild>
                <Link to="/sale?mode=booking">
                  <CalendarClock className="mr-1.5 h-4 w-4" /> New booking
                </Link>
              </Button>
              <Button asChild>
                <Link to="/sale">
                  <Plus className="mr-1.5 h-4 w-4" /> New sale
                </Link>
              </Button>
            </>
          )
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Sales in period" value={summary.count} hint={rs(summary.value)} icon={<ReceiptText className="h-4 w-4" />} />
        <StatTile label="Received in period" value={rs(summary.received)} tone="good" icon={<Wallet className="h-4 w-4" />} />
        <StatTile label="Outstanding balance" value={rs(summary.outstanding)} tone={summary.outstanding > 0 ? 'bad' : undefined} onClick={() => setTab('due')} />
        <StatTile label="Open bookings" value={summary.bookings} hint={rs(summary.bookingValue)} tone="warn" onClick={() => setTab('booked')} />
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sale no., customer, phone, CNIC, chassis or motor no." className="pl-9" />
        </div>
        <Select value={preset} onValueChange={(v) => setPresetRange(v as Preset)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="7d">Last 7 days</SelectItem>
            <SelectItem value="month">This month</SelectItem>
            <SelectItem value="all">All time</SelectItem>
            <SelectItem value="custom">Custom</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="date"
          className="w-40"
          value={range.from}
          onChange={(e) => {
            setPreset('custom');
            setRange((r) => ({ ...r, from: e.target.value }));
          }}
        />
        <Input
          type="date"
          className="w-40"
          value={range.to}
          onChange={(e) => {
            setPreset('custom');
            setRange((r) => ({ ...r, to: e.target.value }));
          }}
        />
        <BranchSelect value={effectiveBranch} onChange={setBranch} />
        {salespeople.length > 1 && (
          <Select value={salesperson} onValueChange={setSalesperson}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All salespeople</SelectItem>
              {salespeople.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mb-3">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="booked">Bookings</TabsTrigger>
          <TabsTrigger value="due">Balance due</TabsTrigger>
          <TabsTrigger value="paid">Paid</TabsTrigger>
          <TabsTrigger value="closed">Returned & cancelled</TabsTrigger>
        </TabsList>
      </Tabs>

      {rows.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-8 w-8" />}
          title="No sales here"
          text={range.from ? 'Try another date range or tab.' : 'Sales and bookings you make appear here.'}
          action={
            can.sell && (
              <Button asChild>
                <Link to="/sale">New sale</Link>
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sale</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Scooter</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, limit).map((s) => {
                  const fin = derived.saleFin.get(s.id);
                  const c = derived.customerById.get(s.customerId);
                  const unitLine = s.lines.find((l) => l.kind === 'unit');
                  const u = unitLine?.unitId ? derived.unitById.get(unitLine.unitId) : undefined;
                  const m = derived.modelById.get(u?.modelId || unitLine?.modelId || s.bookingModelId || '');
                  return (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => navigate(`/sales/${s.id}`)}>
                      <TableCell className="font-mono text-xs font-medium">{s.number}</TableCell>
                      <TableCell className="whitespace-nowrap">{fmtDate(saleDay(s))}</TableCell>
                      <TableCell>
                        <div className="font-medium">{c?.name || '-'}</div>
                        {c?.phone && <div className="text-xs text-muted-foreground">{c.phone}</div>}
                      </TableCell>
                      <TableCell>
                        {m ? (
                          <>
                            <div>
                              {m.brand} {m.name}
                            </div>
                            <div className="font-mono text-xs text-muted-foreground">{u ? u.chassisNo : 'Not yet assigned'}</div>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Parts only</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{PAYMENT_MODE_LABEL[s.paymentMode]}</TableCell>
                      <TableCell className="text-right tabular-nums">{rs(s.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{rs(fin?.paid || 0)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {fin && fin.balance > 0 ? <span className="text-destructive">{rs(fin.balance)}</span> : '-'}
                      </TableCell>
                      <TableCell>
                        <SaleStatusBadge status={fin?.status || s.status} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {rows.length > limit && (
            <div className="border-t p-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                Show more ({rows.length - limit} more)
              </Button>
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}
