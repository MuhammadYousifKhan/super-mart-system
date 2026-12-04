import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Bike,
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  Landmark,
  PiggyBank,
  ReceiptText,
  Search,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_BRANCHES, BranchSelect, Page, PageHeader } from '@/components/showroom/common';
import { RangeFilter } from '@/components/showroom/reports/RangeFilter';
import { presetRange, rangeLabel, type Preset } from '@/components/showroom/reports/range';
import { StockReport, UnitHistoryReport } from '@/components/showroom/reports/StockReports';
import { ProfitPerScooterReport, SalesRegisterReport } from '@/components/showroom/reports/SalesReports';
import { LedgerReport, PayablesReport, ReceivablesReport } from '@/components/showroom/reports/DuesReports';
import {
  CashBookReport,
  CollectionReport,
  ExpenseReportView,
  PnlReport,
  PurchaseRegisterReport,
  WarrantyReport,
} from '@/components/showroom/reports/MoneyReports';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import type { Permissions } from '@/lib/showroom/permissions';
import type { DateRange } from '@/lib/showroom/reports';
import { cn } from '@/lib/utils';

type ReportKey =
  | 'stock'
  | 'unit'
  | 'sales'
  | 'profit'
  | 'receivables'
  | 'payables'
  | 'ledger'
  | 'purchases'
  | 'expenses'
  | 'cashbook'
  | 'pnl'
  | 'installments'
  | 'warranty';

interface ReportDef {
  key: ReportKey;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Uses the date range filter. */
  range: boolean;
  /** Uses the branch filter. */
  branch: boolean;
  needs?: keyof Permissions;
}

const REPORTS: ReportDef[] = [
  { key: 'stock', label: 'Stock', hint: 'Scooters by model, colour, days in stock; parts', icon: Bike, range: false, branch: true },
  { key: 'unit', label: 'Unit history', hint: 'One scooter from supplier to customer', icon: Search, range: false, branch: false },
  { key: 'sales', label: 'Sales register', hint: 'By day, model or salesperson', icon: ReceiptText, range: true, branch: true },
  { key: 'profit', label: 'Profit per scooter', hint: 'Sale price minus all costs', icon: TrendingUp, range: true, branch: true, needs: 'seeProfit' },
  { key: 'receivables', label: 'Customer dues', hint: 'Who owes what; recovery list', icon: Users, range: false, branch: true },
  { key: 'payables', label: 'Supplier dues', hint: 'What we owe, oldest first', icon: Truck, range: false, branch: false, needs: 'purchase' },
  { key: 'ledger', label: 'Ledgers', hint: 'Customer or supplier statement', icon: BookOpen, range: true, branch: false },
  { key: 'purchases', label: 'Purchase register', hint: 'Invoices by supplier and model', icon: FileSpreadsheet, range: true, branch: true, needs: 'purchase' },
  { key: 'expenses', label: 'Expenses', hint: 'By category and month', icon: Wallet, range: true, branch: true },
  { key: 'cashbook', label: 'Cash book / day book', hint: 'Every rupee in and out', icon: Landmark, range: true, branch: true },
  { key: 'pnl', label: 'Profit and loss', hint: 'Monthly P&L', icon: PiggyBank, range: true, branch: true, needs: 'seeProfit' },
  { key: 'installments', label: 'Installment collection', hint: 'Collected vs due, late fees', icon: CalendarClock, range: true, branch: true },
  { key: 'warranty', label: 'Warranty expiry', hint: 'Warranties ending soon', icon: ShieldCheck, range: false, branch: true },
];

export default function Reports() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const available = useMemo(() => REPORTS.filter((r) => !r.needs || can[r.needs]), [can]);
  const requested = params.get('r') as ReportKey | null;
  const current = available.find((r) => r.key === requested) || available[0];

  const [preset, setPreset] = useState<Preset>('month');
  const [range, setRange] = useState<DateRange>(() => presetRange('month'));
  const [branch, setBranch] = useState<string>(ALL_BRANCHES);
  const { branches } = useShowroom();
  const multiBranch = branches.length > 1;
  const period = rangeLabel(range);

  const select = (key: ReportKey) => {
    const next = new URLSearchParams(params);
    next.set('r', key);
    setParams(next, { replace: true });
  };

  const body = (() => {
    const p = { range, branch, period };
    switch (current.key) {
      case 'stock':
        return <StockReport branch={branch} />;
      case 'unit':
        return <UnitHistoryReport />;
      case 'sales':
        return <SalesRegisterReport {...p} />;
      case 'profit':
        return <ProfitPerScooterReport {...p} />;
      case 'receivables':
        return <ReceivablesReport branch={branch} />;
      case 'payables':
        return <PayablesReport />;
      case 'ledger':
        return <LedgerReport range={range} period={period} />;
      case 'purchases':
        return <PurchaseRegisterReport {...p} />;
      case 'expenses':
        return <ExpenseReportView {...p} />;
      case 'cashbook':
        return <CashBookReport {...p} />;
      case 'pnl':
        return <PnlReport {...p} />;
      case 'installments':
        return <CollectionReport {...p} />;
      case 'warranty':
        return <WarrantyReport branch={branch} />;
    }
  })();

  return (
    <Page>
      <PageHeader
        title="Reports"
        icon={<BarChart3 className="h-5 w-5" />}
      />
      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Report list: a sidebar on large screens, a dropdown on small ones. */}
        <div className="lg:hidden">
          <Select value={current.key} onValueChange={(v) => select(v as ReportKey)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {available.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <nav className="hidden w-60 shrink-0 space-y-1 lg:block" aria-label="Reports">
          {available.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => select(r.key)}
              className={cn(
                'flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition',
                r.key === current.key ? 'border-primary/30 bg-primary/10 text-primary' : 'border-transparent hover:bg-accent'
              )}
            >
              <r.icon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{r.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{r.hint}</span>
              </span>
            </button>
          ))}
        </nav>

        <div data-scroll-tables className="min-w-0 flex-1 space-y-4">
          {(current.range || (current.branch && multiBranch)) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
              {current.range && (
                <RangeFilter
                  preset={preset}
                  range={range}
                  onChange={(p, r) => {
                    setPreset(p);
                    setRange(r);
                  }}
                />
              )}
              {current.branch && <BranchSelect value={branch} onChange={setBranch} />}
              {current.range && <span className="ml-auto text-sm text-muted-foreground">{period}</span>}
            </div>
          )}
          {body}
        </div>
      </div>
    </Page>
  );
}
