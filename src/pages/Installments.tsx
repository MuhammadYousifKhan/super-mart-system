import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CalendarDays, MessageCircle, MessageSquare, Printer, Wallet } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { EmptyState, InstallmentBadge, Page, PageHeader, SaleStatusBadge, StatTile } from '@/components/showroom/common';
import { ReceivePaymentDialog } from '@/components/showroom/PaymentDialogs';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { type InstallmentFin, daysOf } from '@/lib/showroom/derive';
import { addPeriods } from '@/lib/showroom/installments';
import { cmpText, dayOf, fmtDate, parseDay, rs, todayStr } from '@/lib/showroom/format';
import { fillTemplate, openWhatsApp } from '@/lib/showroom/messaging';
import { printReport, type ReportColumn } from '@/lib/reportExport';
import { cn } from '@/lib/utils';
import type { Customer, Installment, Sale } from '@/types/showroom';
import { ShowMore } from '@/components/showroom/showMore';

interface InstRow {
  inst: Installment;
  sale: Sale;
  customer?: Customer;
  scooter: string;
  model: string;
  fin: InstallmentFin;
}

function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export default function Installments() {
  const { data, derived, settings, logMessage } = useShowroom();
  const { can } = useAuth();
  const [collect, setCollect] = useState<{ customerId: string; saleId: string } | null>(null);
  const [tab, setTab] = useState('overdue');
  const today = derived.today;
  const weekEnd = addDays(today, 7);

  const scooterOf = (sale: Sale) => {
    const line = sale.lines.find((l) => l.kind === 'unit');
    const u = line?.unitId ? derived.unitById.get(line.unitId) : undefined;
    const m = derived.modelById.get(line?.modelId || u?.modelId || '');
    return { scooter: `${m ? `${m.brand} ${m.name}` : line?.description || '-'}${u ? ` · ${u.chassisNo}` : ''}`, model: m ? `${m.brand} ${m.name}` : line?.description || 'scooter' };
  };

  const open = useMemo<InstRow[]>(() => {
    const rows: InstRow[] = [];
    // Only installments still to be paid, not every installment ever made.
    for (const inst of derived.openInstallments.values()) {
      const fin = derived.instFin.get(inst.id);
      const sale = derived.saleById.get(inst.saleId);
      if (!fin || !sale || sale.status === 'returned' || sale.status === 'cancelled' || fin.remaining <= 0.5) continue;
      rows.push({ inst, sale, customer: derived.customerById.get(sale.customerId), fin, ...scooterOf(sale) });
    }
    return rows.sort((a, b) => cmpText(a.inst.dueDate, b.inst.dueDate) || a.inst.seq - b.inst.seq || cmpText(a.sale.number, b.sale.number));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derived]);

  const dueToday = open.filter((r) => r.fin.state === 'due_today');
  const overdue = open.filter((r) => r.fin.state === 'overdue').sort((a, b) => b.fin.daysLate - a.fin.daysLate);
  const week = open.filter((r) => r.fin.state === 'overdue' || (r.inst.dueDate >= today && r.inst.dueDate <= weekEnd));
  const upcoming = useMemo(() => {
    // The next unpaid installment of each plan that is not yet due.
    const seen = new Set<string>();
    const out: InstRow[] = [];
    for (const r of open) {
      if (r.fin.state !== 'upcoming' || seen.has(r.sale.id)) continue;
      seen.add(r.sale.id);
      out.push(r);
    }
    return out;
  }, [open]);

  const promised = useMemo(
    () =>
      data.sales
        .filter((s) => !s.isDeleted && !s.plan && s.promisedDate && (s.status === 'open' || s.status === 'paid'))
        .map((s) => ({ sale: s, fin: derived.saleFin.get(s.id)!, customer: derived.customerById.get(s.customerId), ...scooterOf(s) }))
        .filter((r) => r.fin && r.fin.balance > 0.5)
        .sort((a, b) => cmpText(a.sale.promisedDate, b.sale.promisedDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sales, derived]
  );

  const plans = useMemo(
    () =>
      data.sales
        .filter((s) => !s.isDeleted && s.plan && s.status !== 'cancelled')
        .map((s) => {
          const insts = derived.installmentsBySale.get(s.id) || [];
          const next = insts.find((i) => (derived.instFin.get(i.id)?.remaining || 0) > 0.5);
          const overdueCount = insts.filter((i) => derived.instFin.get(i.id)?.state === 'overdue').length;
          const paidCount = insts.filter((i) => derived.instFin.get(i.id)?.state === 'paid').length;
          return { sale: s, fin: derived.saleFin.get(s.id)!, customer: derived.customerById.get(s.customerId), next, overdueCount, paidCount, count: insts.length, ...scooterOf(s) };
        })
        .sort((a, b) => b.overdueCount - a.overdueCount || cmpText(a.next?.dueDate || '9', b.next?.dueDate || '9')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sales, derived]
  );

  const collectedThisMonth = useMemo(() => {
    const month = today.slice(0, 7);
    let t = 0;
    // Only this month's receipts, from the by-day index.
    for (const list of daysOf(derived.paymentsByDay, `${month}-01`, `${month}-31`)) {
      for (const p of list) {
        if (p.reversalOfId || derived.reversedIds.has(p.id) || p.direction !== 'in' || p.partyType !== 'customer') continue;
        for (const a of p.allocations || []) if (a.installmentId) t += a.amount;
      }
    }
    return t;
  }, [derived, today]);

  const sum = (rows: InstRow[]) => rows.reduce((t, r) => t + r.fin.remaining, 0);
  const activePlans = plans.filter((p) => p.fin.balance > 0.5 && p.sale.status !== 'returned').length;

  const sendWhatsApp = (r: InstRow) => {
    if (!r.customer?.phone) {
      toast.error('This customer has no phone number.');
      return;
    }
    const template = r.fin.state === 'overdue' ? settings.messaging.overdueTemplate : settings.messaging.reminderTemplate;
    const text = fillTemplate(template, {
      name: r.customer.name,
      seq: r.inst.seq,
      amount: rs(r.fin.remaining),
      model: r.model,
      date: fmtDate(r.inst.dueDate),
      store: settings.storeName,
    });
    openWhatsApp(r.customer.phone, text);
    void logMessage({ channel: 'whatsapp', recipient: r.customer.phone, customerId: r.customer.id, text, status: 'opened', relatedType: 'installment', relatedId: r.inst.id });
  };

  const sendSms = (r: InstRow) => {
    if (!r.customer?.phone) {
      toast.error('This customer has no phone number.');
      return;
    }
    const template = r.fin.state === 'overdue' ? settings.messaging.overdueTemplate : settings.messaging.reminderTemplate;
    const text = fillTemplate(template, {
      name: r.customer.name,
      seq: r.inst.seq,
      amount: rs(r.fin.remaining),
      model: r.model,
      date: fmtDate(r.inst.dueDate),
      store: settings.storeName,
    });
    void logMessage({ channel: 'sms', recipient: r.customer.phone, customerId: r.customer.id, text, status: 'queued', relatedType: 'installment', relatedId: r.inst.id });
    toast.info('SMS queued. Automatic SMS sending will be switched on later (Settings > Messaging).');
  };

  const printList = (title: string, rows: InstRow[]) => {
    const columns: ReportColumn<InstRow>[] = [
      { header: 'Customer', value: (r) => r.customer?.name || '-' },
      { header: 'Phone', value: (r) => r.customer?.phone || '' },
      { header: 'Sale', value: (r) => r.sale.number },
      { header: 'Scooter', value: (r) => r.scooter },
      { header: 'No.', value: (r) => r.inst.seq, format: 'number' },
      { header: 'Due date', value: (r) => r.inst.dueDate, format: 'date' },
      { header: 'Late fee', value: (r) => r.inst.lateFee || null, format: 'money' },
      { header: 'Remaining', value: (r) => r.fin.remaining, format: 'money' },
      { header: 'Days late', value: (r) => r.fin.daysLate || null, format: 'number' },
      { header: 'Remarks', value: () => '' },
    ];
    printReport({
      title,
      storeName: settings.storeName,
      subtitle: `As of ${fmtDate(today)}`,
      summary: [
        ['Installments', String(rows.length)],
        ['Amount to recover', rs(sum(rows))],
      ],
      columns,
      rows,
      footer: ['', '', '', '', '', '', '', sum(rows), '', ''],
    });
  };

  const instTable = (rows: InstRow[], emptyTitle: string) =>
    rows.length === 0 ? (
      <EmptyState icon={<CalendarClock className="h-8 w-8" />} title={emptyTitle} />
    ) : (
      <ShowMore rows={rows}>
        {(visible, more) => (
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Sale</TableHead>
              <TableHead>Scooter</TableHead>
              <TableHead className="text-center">No.</TableHead>
              <TableHead>Due date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Late fee</TableHead>
              <TableHead className="text-right">Remaining</TableHead>
              <TableHead className="text-right">Days late</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((r) => (
              <TableRow key={r.inst.id}>
                <TableCell className="whitespace-nowrap">
                  {r.customer ? (
                    <Link to={`/customers/${r.customer.id}`} className="font-medium hover:underline">
                      {r.customer.name}
                    </Link>
                  ) : (
                    '-'
                  )}
                  <div className="text-xs text-muted-foreground">{r.customer?.phone}</div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Link to={`/sales/${r.sale.id}`} className="font-mono text-xs hover:underline">
                    {r.sale.number}
                  </Link>
                </TableCell>
                <TableCell className="max-w-[220px] truncate text-xs">{r.scooter}</TableCell>
                <TableCell className="text-center tabular-nums">
                  {r.inst.seq}/{r.sale.plan?.count}
                </TableCell>
                <TableCell className="whitespace-nowrap">{fmtDate(r.inst.dueDate)}</TableCell>
                <TableCell className="text-right tabular-nums">{rs(r.inst.amount)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.inst.lateFee ? rs(r.inst.lateFee) : '-'}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{rs(r.fin.remaining)}</TableCell>
                <TableCell className={cn('text-right tabular-nums', r.fin.daysLate > 0 && 'text-destructive')}>{r.fin.daysLate || '-'}</TableCell>
                <TableCell>
                  <InstallmentBadge state={r.fin.state} partial={r.fin.isPartial} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {can.receivePayments && (
                    <Button size="sm" className="mr-1" onClick={() => setCollect({ customerId: r.sale.customerId, saleId: r.sale.id })}>
                      Collect
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" title="WhatsApp reminder" onClick={() => sendWhatsApp(r)} disabled={!r.customer?.phone}>
                    <MessageCircle className="h-4 w-4" />
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button variant="ghost" size="icon" onClick={() => sendSms(r)} disabled={!r.customer?.phone}>
                          <MessageSquare className={cn('h-4 w-4', !settings.messaging.smsEnabled && 'opacity-50')} />
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {settings.messaging.smsEnabled ? 'Queue SMS reminder' : 'SMS sending is switched on later: the reminder is queued'}
                    </TooltipContent>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {more}
      </div>
        )}
      </ShowMore>
    );

  const printButton = (title: string, rows: InstRow[]) => (
    <div className="mb-3 flex justify-end">
      <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => printList(title, rows)}>
        <Printer className="mr-1.5 h-4 w-4" /> Print list
      </Button>
    </div>
  );

  return (
    <Page>
      <PageHeader title="Installments & recovery" icon={<CalendarClock className="h-5 w-5" />} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Due today" value={dueToday.length} hint={rs(sum(dueToday))} tone={dueToday.length ? 'warn' : undefined} icon={<CalendarDays className="h-4 w-4" />} onClick={() => setTab('today')} />
        <StatTile label="Overdue" value={overdue.length} hint={rs(sum(overdue))} tone={overdue.length ? 'bad' : undefined} icon={<AlertTriangle className="h-4 w-4" />} onClick={() => setTab('overdue')} />
        <StatTile label="Collected this month" value={rs(collectedThisMonth)} tone="good" icon={<Wallet className="h-4 w-4" />} />
        <StatTile label="Active plans" value={activePlans} onClick={() => setTab('plans')} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 flex h-auto flex-wrap">
          <TabsTrigger value="today">Due today ({dueToday.length})</TabsTrigger>
          <TabsTrigger value="overdue">Overdue ({overdue.length})</TabsTrigger>
          <TabsTrigger value="week">This week's recovery ({week.length})</TabsTrigger>
          <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
          <TabsTrigger value="promised">Promised dates ({promised.length})</TabsTrigger>
          <TabsTrigger value="plans">All plans ({plans.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="today">
          {printButton('Installments due today', dueToday)}
          {instTable(dueToday, 'Nothing due today')}
        </TabsContent>
        <TabsContent value="overdue">
          {printButton('Overdue installments', overdue)}
          {instTable(overdue, 'No overdue installments')}
        </TabsContent>
        <TabsContent value="week">
          {printButton(`Recovery list: overdue and due by ${fmtDate(weekEnd)}`, week)}
          {instTable(week, 'Nothing to recover this week')}
        </TabsContent>
        <TabsContent value="upcoming">
          <p className="mb-3 text-sm text-muted-foreground">The next installment of every plan that is not due yet.</p>
          {instTable(upcoming, 'No upcoming installments')}
        </TabsContent>

        <TabsContent value="promised">
          {promised.length === 0 ? (
            <EmptyState title="No promised payments" text="Partial-payment sales with a promised date for the balance appear here." />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Sale</TableHead>
                    <TableHead>Scooter</TableHead>
                    <TableHead>Promised date</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {promised.map((r) => {
                    const late = (r.sale.promisedDate || '') < today;
                    return (
                      <TableRow key={r.sale.id}>
                        <TableCell>
                          {r.customer ? (
                            <Link to={`/customers/${r.customer.id}`} className="font-medium hover:underline">
                              {r.customer.name}
                            </Link>
                          ) : (
                            '-'
                          )}
                          <div className="text-xs text-muted-foreground">{r.customer?.phone}</div>
                        </TableCell>
                        <TableCell>
                          <Link to={`/sales/${r.sale.id}`} className="font-mono text-xs hover:underline">
                            {r.sale.number}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[240px] truncate text-xs">{r.scooter}</TableCell>
                        <TableCell className={cn('whitespace-nowrap', late && 'font-medium text-destructive')}>
                          {fmtDate(r.sale.promisedDate)}
                          {late && ' (passed)'}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{rs(r.fin.balance)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          {can.receivePayments && (
                            <Button size="sm" className="mr-1" onClick={() => setCollect({ customerId: r.sale.customerId, saleId: r.sale.id })}>
                              Collect
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="WhatsApp reminder"
                            disabled={!r.customer?.phone}
                            onClick={() => {
                              if (!r.customer?.phone) return;
                              const text = `Dear ${r.customer.name}, the balance of ${rs(r.fin.balance)} for ${r.model} (${r.sale.number}) was promised for ${fmtDate(r.sale.promisedDate)}. Please clear it. - ${settings.storeName}`;
                              openWhatsApp(r.customer.phone, text);
                              void logMessage({ channel: 'whatsapp', recipient: r.customer.phone, customerId: r.customer.id, text, status: 'opened', relatedType: 'sale', relatedId: r.sale.id });
                            }}
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="plans">
          {plans.length === 0 ? (
            <EmptyState title="No installment plans yet" text="Plans are set up on the sale screen with the Installment plan payment mode." />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sale</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Scooter</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead className="text-center">Paid</TableHead>
                    <TableHead className="text-right">Collected</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Next due</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plans.map((p) => {
                    const plan = p.sale.plan!;
                    const lastDue = addPeriods(plan.firstDueDate, plan.count - 1, plan.frequency);
                    return (
                      <TableRow key={p.sale.id}>
                        <TableCell>
                          <Link to={`/sales/${p.sale.id}`} className="font-mono text-xs hover:underline">
                            {p.sale.number}
                          </Link>
                        </TableCell>
                        <TableCell>
                          {p.customer ? (
                            <Link to={`/customers/${p.customer.id}`} className="hover:underline">
                              {p.customer.name}
                            </Link>
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-xs">{p.scooter}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {plan.count} × {rs(plan.installmentAmount)} {plan.frequency}
                          <div className="text-muted-foreground">
                            {fmtDate(plan.firstDueDate)} → {fmtDate(lastDue)}
                          </div>
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {p.paidCount}/{p.count}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{rs(p.fin.paid)}</TableCell>
                        <TableCell className={cn('text-right font-semibold tabular-nums', p.fin.balance > 0.5 && 'text-destructive')}>{rs(p.fin.balance)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {p.next ? fmtDate(p.next.dueDate) : '-'}
                          {p.overdueCount > 0 && <div className="text-destructive">{p.overdueCount} overdue</div>}
                        </TableCell>
                        <TableCell>
                          <SaleStatusBadge status={p.fin.status} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {collect && (
        <ReceivePaymentDialog open={!!collect} onOpenChange={(o) => !o && setCollect(null)} customerId={collect.customerId} saleId={collect.saleId} />
      )}
    </Page>
  );
}
