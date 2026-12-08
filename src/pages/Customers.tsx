import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Search, UserPlus, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { EmptyState, Page, PageHeader, StatTile } from '@/components/showroom/common';
import { CustomerFormDialog } from '@/components/showroom/CustomerPicker';
import { useShowroom } from '@/contexts/useShowroom';
import { WALK_IN_CUSTOMER_ID } from '@/data/defaults';
import { isDelivered } from '@/lib/showroom/derive';
import { cmpName, fmtDate, rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import { useShowMore } from '@/components/showroom/showMore';

type Filter = 'all' | 'owe' | 'credit' | 'overdue';

export default function Customers() {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    const scooters = new Map<string, number>();
    for (const s of data.sales) {
      if (s.isDeleted || !isDelivered(s) || s.status === 'returned') continue;
      const n = s.lines.filter((l) => l.kind === 'unit' && l.unitId).length;
      if (n) scooters.set(s.customerId, (scooters.get(s.customerId) || 0) + n);
    }
    const lastPay = new Map<string, string>();
    for (const p of data.payments) {
      if (p.isDeleted || p.partyType !== 'customer' || p.direction !== 'in' || p.reversalOfId || derived.reversedIds.has(p.id)) continue;
      if (p.kind === 'trade_in' || p.kind === 'credit_applied') continue;
      const prev = lastPay.get(p.partyId);
      if (!prev || p.date > prev) lastPay.set(p.partyId, p.date);
    }
    // Only installments still to be paid can be overdue.
    const overdue = new Set<string>();
    for (const i of derived.openInstallments.values()) {
      if (derived.instFin.get(i.id)?.state === 'overdue') overdue.add(i.customerId);
    }
    return data.customers
      .filter((c) => !c.isDeleted)
      .map((c) => ({
        c,
        balance: derived.customerBalance.get(c.id) || 0,
        scooters: scooters.get(c.id) || 0,
        lastPayment: lastPay.get(c.id),
        overdue: overdue.has(c.id),
      }))
      .filter((r) => r.c.id !== WALK_IN_CUSTOMER_ID || Math.abs(r.balance) > 0.5);
  }, [data, derived]);

  const stats = useMemo(() => {
    let receivable = 0;
    let credit = 0;
    let overdue = 0;
    for (const r of rows) {
      if (r.balance > 0) receivable += r.balance;
      else credit += -r.balance;
      if (r.overdue) overdue++;
    }
    return { receivable, credit, overdue };
  }, [rows]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const digits = t.replace(/\D/g, '');
    return rows
      .filter((r) => {
        if (filter === 'owe' && r.balance <= 0.5) return false;
        if (filter === 'credit' && r.balance >= -0.5) return false;
        if (filter === 'overdue' && !r.overdue) return false;
        if (!t) return true;
        return (
          r.c.name.toLowerCase().includes(t) ||
          (r.c.fatherName || '').toLowerCase().includes(t) ||
          (digits.length >= 3 && (r.c.phone || '').replace(/\D/g, '').includes(digits)) ||
          (digits.length >= 3 && (r.c.cnic || '').replace(/\D/g, '').includes(digits))
        );
      })
      .sort((a, b) => (filter === 'owe' || filter === 'overdue' ? b.balance - a.balance : cmpName(a.c.name, b.c.name)));
  }, [rows, q, filter]);

  const { visible, more } = useShowMore(shown);
  return (
    <Page>
      <PageHeader
        title="Customers"
        icon={<Users className="h-5 w-5" />}
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlus className="mr-2 h-4 w-4" /> New customer
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Customers" value={rows.length} icon={<Users className="h-4 w-4" />} />
        <StatTile label="Total receivable" value={rs(stats.receivable)} tone="bad" icon={<Wallet className="h-4 w-4" />} onClick={() => setFilter('owe')} />
        <StatTile
          label="With overdue installments"
          value={stats.overdue}
          tone={stats.overdue ? 'bad' : undefined}
          icon={<AlertTriangle className="h-4 w-4" />}
          onClick={() => setFilter('overdue')}
        />
        <StatTile label="Customer credit (advances)" value={rs(stats.credit)} tone="good" onClick={() => setFilter('credit')} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or CNIC" className="pl-9" />
        </div>
        <ToggleGroup type="single" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} variant="outline" size="sm">
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          <ToggleGroupItem value="owe">Owe money</ToggleGroupItem>
          <ToggleGroupItem value="credit">Have credit</ToggleGroupItem>
          <ToggleGroupItem value="overdue">Overdue</ToggleGroupItem>
        </ToggleGroup>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} shown</span>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<Users className="h-8 w-8" />}
          title={rows.length ? 'No customer matches' : 'No customers yet'}
          text={rows.length ? 'Try another name, phone or filter.' : 'Customers are added here or from the sale screen.'}
          action={!rows.length && <Button onClick={() => setAdding(true)}>Add the first customer</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>CNIC</TableHead>
                <TableHead className="text-center">Scooters</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead>Last payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map(({ c, balance, scooters, lastPayment, overdue }) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/customers/${c.id}`)}>
                  <TableCell>
                    <div className="font-medium">
                      {c.name}
                      {c.isActive === false && <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>}
                    </div>
                    {c.fatherName && <div className="text-xs text-muted-foreground">s/o {c.fatherName}</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{c.phone || '-'}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{c.cnic || '-'}</TableCell>
                  <TableCell className="text-center tabular-nums">{scooters || '-'}</TableCell>
                  <TableCell className="text-right">
                    <span className={cn('font-semibold tabular-nums', balance > 0.5 ? 'text-destructive' : balance < -0.5 ? 'text-success' : 'text-muted-foreground')}>
                      {balance > 0.5 ? rs(balance) : balance < -0.5 ? `${rs(-balance)} credit` : 'Nil'}
                    </span>
                    {overdue && <div className="text-xs text-destructive">overdue installment</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{lastPayment ? fmtDate(lastPayment) : '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {more}
        </div>
      )}

      <CustomerFormDialog open={adding} onOpenChange={setAdding} />
    </Page>
  );
}
