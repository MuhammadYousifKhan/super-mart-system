import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Banknote,
  Bike,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileText,
  HandCoins,
  LayoutDashboard,
  Package,
  PackagePlus,
  PiggyBank,
  ReceiptText,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ALL_BRANCHES, BranchSelect, EmptyState, Page, PageHeader, SaleStatusBadge, StatTile } from '@/components/showroom/common';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { fmtDate, num, rs } from '@/lib/showroom/format';
import { dashboardStats, profitAndLoss } from '@/lib/showroom/reports';
import { presetRange } from '@/components/showroom/reports/range';
import { cn } from '@/lib/utils';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const { data, derived, branchId, branches } = useShowroom();
  const navigate = useNavigate();
  // Admins see every branch by default; other staff start on their own branch.
  const [branch, setBranch] = useState<string>(can.manageBranches || branches.length <= 1 ? ALL_BRANCHES : branchId);
  const today = derived.today;

  const s = useMemo(() => dashboardStats(data, derived, { branch, today }), [data, derived, branch, today]);
  const monthProfit = useMemo(
    () => (can.seeProfit ? profitAndLoss(data, derived, { range: presetRange('month', new Date(`${today}T12:00:00`)), branch }).total : undefined),
    [can.seeProfit, data, derived, branch, today]
  );
  const maxStock = Math.max(1, ...s.stockByModel.map((m) => m.count + m.booked));

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        icon={<LayoutDashboard className="h-5 w-5" />}
        subtitle={`${greeting()}, ${user?.fullName?.split(' ')[0] || ''} · ${fmtDate(today)}`}
        actions={
          <>
            <BranchSelect value={branch} onChange={setBranch} />
            {can.sell && (
              <Button variant="outline" size="sm" onClick={() => navigate('/sale?mode=booking')}>
                <CalendarDays className="h-4 w-4" /> New booking
              </Button>
            )}
            {can.receivePayments && (
              <Button variant="outline" size="sm" onClick={() => navigate('/installments')}>
                <HandCoins className="h-4 w-4" /> Collect payment
              </Button>
            )}
            {can.purchase && (
              <Button variant="outline" size="sm" onClick={() => navigate('/purchases/new')}>
                <PackagePlus className="h-4 w-4" /> Stock-in
              </Button>
            )}
            {can.addExpense && (
              <Button variant="outline" size="sm" onClick={() => navigate('/expenses')}>
                <Wallet className="h-4 w-4" /> Expense
              </Button>
            )}
            {can.sell && (
              <Button size="sm" onClick={() => navigate('/sale')}>
                <ShoppingCart className="h-4 w-4" /> New sale
              </Button>
            )}
          </>
        }
      />

      {/* The owner's daily questions: what was sold, what money came in, what is owed. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          className="relative cursor-pointer overflow-hidden border-0 bg-gradient-to-br from-[#0f1c3f] via-[#13306e] to-[#1d4ed8] text-white shadow-raised transition-shadow hover:shadow-pop sm:col-span-2"
          onClick={() => navigate('/sales')}
        >
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl" />
          <CardContent className="relative p-6">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-white/70">Today's sales</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                <ReceiptText className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[34px] font-semibold leading-none tracking-tight tabular-nums">{rs(s.todaySales.value)}</p>
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
              <HeroStat label="Cash received" value={rs(s.cashToday)} />
              <HeroStat label="Scooters sold" value={num(s.todaySales.scooters)} sub={`${num(s.todaySales.count)} sale${s.todaySales.count === 1 ? '' : 's'}`} />
              <HeroStat label="Bookings" value={num(s.todayBookings.count)} sub={s.todayBookings.count ? rs(s.todayBookings.value) : undefined} />
            </div>
          </CardContent>
        </Card>
        <StatTile
          label="Cash in hand"
          value={rs(s.cashInHand)}
          icon={<Wallet className="h-4 w-4" />}
          hint={`Bank ${rs(s.bankTotal)} · Wallets ${rs(s.walletTotal)}`}
          onClick={() => navigate('/reports?r=cashbook')}
        />
        <StatTile
          label="Customers owe"
          value={rs(s.receivables)}
          icon={<Users className="h-4 w-4" />}
          onClick={() => navigate('/reports?r=receivables')}
        />
        {[
          <StatTile
            key="inst"
            label="Installments due"
            value={rs(s.overdue.amount + s.dueToday.amount)}
            icon={<CalendarClock className="h-4 w-4" />}
            hint={`${num(s.overdue.count)} overdue · ${num(s.dueToday.count)} due today`}
            tone={s.overdue.count ? 'bad' : s.dueToday.count ? 'warn' : 'good'}
            onClick={() => navigate('/installments')}
          />,
          <StatTile
            key="stock"
            label="Scooters in stock"
            value={num(s.stockTotal)}
            icon={<Bike className="h-4 w-4" />}
            hint={`Cost value ${rs(s.stockCost)}`}
            onClick={() => navigate('/stock')}
          />,
          can.purchase ? (
            <StatTile
              key="sup"
              label="Owed to suppliers"
              value={rs(s.owedToSuppliers)}
              icon={<Truck className="h-4 w-4" />}
              onClick={() => navigate('/suppliers')}
            />
          ) : null,
          monthProfit ? (
            <StatTile
              key="profit"
              label="This month's profit"
              value={rs(monthProfit.net)}
              icon={<PiggyBank className="h-4 w-4" />}
              hint={`Revenue ${rs(monthProfit.revenue)} · expenses ${rs(monthProfit.opex)}`}
              tone={monthProfit.net < 0 ? 'bad' : 'good'}
              onClick={() => navigate('/reports?r=pnl')}
            />
          ) : null,
          <StatTile
            key="bookings"
            label="Open bookings"
            value={num(s.openBookings.length)}
            icon={<ClipboardList className="h-4 w-4" />}
            onClick={() => navigate('/sales')}
          />,
          <StatTile
            key="regs"
            label="Registrations pending"
            value={num(s.pendingRegistrations)}
            icon={<FileText className="h-4 w-4" />}
            tone={s.pendingRegistrations ? 'warn' : undefined}
            onClick={() => navigate('/registrations')}
          />,
        ]
          .filter(Boolean)
          .slice(0, 4)}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        {/* Stock by model */}
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">Scooters in stock by model</CardTitle>
            <Button asChild variant="link" size="sm" className="h-auto p-0">
              <Link to="/reports?r=stock">Stock report</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {s.stockByModel.length === 0 ? (
              <EmptyState
                icon={<Bike className="h-8 w-8" />}
                title="No scooters in stock"
                text="Scooters come in through a purchase invoice (stock-in)."
                action={
                  can.purchase ? (
                    <Button size="sm" onClick={() => navigate('/purchases/new')}>
                      <PackagePlus className="mr-2 h-4 w-4" /> Stock-in
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-2.5">
                {s.stockByModel.map((m) => (
                  <div key={m.modelId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                    <span className="truncate text-sm font-medium">{m.label}</span>
                    <div className="order-3 col-span-2 flex h-2 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(m.count / maxStock) * 100}%` }} />
                      {m.booked > 0 && <div className="ml-0.5 h-full rounded-full bg-primary/35" style={{ width: `${(m.booked / maxStock) * 100}%` }} />}
                    </div>
                    <span className="text-right text-sm tabular-nums">
                      <b>{m.count}</b>
                      {m.booked > 0 && <span className="text-muted-foreground"> + {m.booked} booked</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Needs attention */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Needs attention</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <AttentionRow
              icon={<FileText className="h-4 w-4" />}
              label="Registrations not handed over"
              value={s.pendingRegistrations}
              to="/registrations"
            />
            <AttentionRow icon={<ClipboardList className="h-4 w-4" />} label="Open bookings" value={s.openBookings.length} to="/sales" />
            <AttentionRow icon={<Package className="h-4 w-4" />} label="Parts low on stock" value={s.lowStockParts.length} to="/stock" />
            {s.lowStockParts.length > 0 && (
              <div className="rounded-lg border bg-muted/30 p-2">
                {s.lowStockParts.slice(0, 5).map(({ part, qty }) => (
                  <div key={part.id} className="flex justify-between gap-2 py-0.5">
                    <span className="truncate">{part.name}</span>
                    <span className={cn('tabular-nums', qty <= 0 ? 'text-destructive' : 'text-warning')}>
                      {num(qty)} left (min {num(part.minQty)})
                    </span>
                  </div>
                ))}
              </div>
            )}
            {s.recurringDue.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recurring expenses this month</p>
                <div className="rounded-lg border bg-muted/30 p-2">
                  {s.recurringDue.map(({ item, dueDay, overdue }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate('/expenses')}
                      className="flex w-full justify-between gap-2 py-0.5 text-left hover:text-primary"
                    >
                      <span className="truncate">
                        {item.category}
                        {item.note ? ` · ${item.note}` : ''}
                      </span>
                      <span className={cn('whitespace-nowrap tabular-nums', overdue && 'text-warning')}>
                        {rs(item.amount)} · {overdue ? 'due' : fmtDate(dueDay)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        {/* Recent sales */}
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">Recent sales</CardTitle>
            <Button asChild variant="link" size="sm" className="h-auto p-0">
              <Link to="/sales">All sales</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {s.recentSales.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No sales yet.</p>
            ) : (
              <div className="divide-y">
                {s.recentSales.map((sale) => {
                  const fin = derived.saleFin.get(sale.id);
                  const unitLine = sale.lines.find((l) => l.kind === 'unit');
                  return (
                    <button
                      key={sale.id}
                      type="button"
                      onClick={() => navigate(`/sales/${sale.id}`)}
                      className="flex w-full items-center gap-3 py-2 text-left hover:bg-accent/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {sale.number} · {derived.customerById.get(sale.customerId)?.name || 'Customer'}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {fmtDate(sale.deliveredAt || sale.date)} · {unitLine ? unitLine.description : sale.lines.map((l) => l.description).join(', ')}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-sm tabular-nums">{rs(sale.total)}</span>
                        <SaleStatusBadge status={fin?.status || sale.status} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Open bookings */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Open bookings</CardTitle>
          </CardHeader>
          <CardContent>
            {s.openBookings.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No scooters booked.</p>
            ) : (
              <div className="divide-y">
                {s.openBookings.slice(0, 8).map((b) => {
                  const fin = derived.saleFin.get(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => navigate(`/sales/${b.id}`)}
                      className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-accent/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{derived.customerById.get(b.customerId)?.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {b.lines.find((l) => l.kind === 'unit')?.description} · since {fmtDate(b.date)}
                        </div>
                      </div>
                      <div className="text-right text-xs">
                        <div className="tabular-nums">Advance {rs(fin?.paid || 0)}</div>
                        <div className="tabular-nums text-muted-foreground">Due {rs(fin?.balance || 0)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}

function HeroStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-white/60">{label}</p>
      <p className="mt-0.5 truncate text-[17px] font-semibold tabular-nums">{value}</p>
      {sub && <p className="truncate text-xs text-white/50">{sub}</p>}
    </div>
  );
}

function AttentionRow({ icon, label, value, to }: { icon: React.ReactNode; label: string; value: number; to: string }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 hover:bg-accent/40">
      <span className="flex items-center gap-2 text-muted-foreground">
        {icon}
        <span className="text-foreground">{label}</span>
      </span>
      <span className={cn('min-w-[2rem] rounded-full px-2 text-center text-xs font-bold tabular-nums', value > 0 ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground')}>
        {value}
      </span>
    </Link>
  );
}
