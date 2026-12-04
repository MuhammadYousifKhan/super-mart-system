import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { InstallmentState } from '@/lib/showroom/derive';
import { SALE_STATUS_LABEL, UNIT_STATUS_LABEL } from '@/lib/showroom/derive';
import type { RegistrationStatus, SaleStatus, UnitStatus, WarrantyClaimStatus } from '@/types/showroom';
import { CLAIM_STATUS_LABEL } from '@/lib/showroom/warranty';
import { useShowroom } from '@/contexts/useShowroom';

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && (
          <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-card text-primary shadow-card sm:flex [&_svg]:h-5 [&_svg]:w-5">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-foreground">{title}</h1>
          {subtitle && <div className="mt-0.5 text-[13.5px] text-muted-foreground">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Page body: centred, with the standard padding. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-[1600px] px-4 py-5 md:px-8 md:py-7', className)}>{children}</div>;
}

/** Card section title row: title, optional description, optional actions on the right. */
export function SectionHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TILE_TONE = {
  good: { value: 'text-success', icon: 'bg-success/10 text-success' },
  bad: { value: 'text-destructive', icon: 'bg-destructive/10 text-destructive' },
  warn: { value: 'text-warning', icon: 'bg-warning/10 text-warning' },
  primary: { value: 'text-primary', icon: 'bg-primary/10 text-primary' },
  none: { value: 'text-foreground', icon: 'bg-muted text-muted-foreground' },
};

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'good' | 'bad' | 'warn' | 'primary';
  onClick?: () => void;
}) {
  const t = TILE_TONE[tone || 'none'];
  return (
    <Card
      className={cn('group relative overflow-hidden', onClick && 'cursor-pointer transition-[box-shadow,border-color] hover:border-primary/30 hover:shadow-raised')}
      onClick={onClick}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[12.5px] font-medium text-muted-foreground">{label}</p>
          {icon && (
            <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg [&_svg]:h-4 [&_svg]:w-4', tone ? t.icon : 'bg-primary/10 text-primary')}>
              {icon}
            </span>
          )}
        </div>
        <p className={cn('mt-2 text-[26px] font-semibold leading-none tracking-tight tabular-nums', t.value)}>{value}</p>
        {hint && <div className="mt-2 text-[12px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

/** Small coloured status pill with a dot. */
function StatusPill({ tone, children, className }: { tone: string; children: ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap border-transparent', tone, className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {children}
    </Badge>
  );
}

const UNIT_TONE: Record<UnitStatus, string> = {
  in_stock: 'bg-success/10 text-success',
  booked: 'bg-warning/10 text-warning',
  sold_due: 'bg-destructive/10 text-destructive',
  sold_paid: 'bg-primary/10 text-primary',
  returned: 'bg-muted text-muted-foreground',
};

export function UnitStatusBadge({ status }: { status: UnitStatus }) {
  return (
    <StatusPill tone={UNIT_TONE[status]}>{UNIT_STATUS_LABEL[status]}</StatusPill>
  );
}

const SALE_TONE: Record<SaleStatus, string> = {
  booked: 'bg-warning/10 text-warning',
  open: 'bg-destructive/10 text-destructive',
  paid: 'bg-success/10 text-success',
  returned: 'bg-muted text-muted-foreground',
  cancelled: 'bg-muted text-muted-foreground line-through',
};

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  return (
    <StatusPill tone={SALE_TONE[status]}>{SALE_STATUS_LABEL[status]}</StatusPill>
  );
}

const INST_LABEL: Record<InstallmentState, string> = { paid: 'Paid', overdue: 'Overdue', due_today: 'Due today', upcoming: 'Upcoming' };
const INST_TONE: Record<InstallmentState, string> = {
  paid: 'bg-success/10 text-success',
  overdue: 'bg-destructive/10 text-destructive',
  due_today: 'bg-warning/10 text-warning',
  upcoming: 'bg-muted text-muted-foreground',
};

export function InstallmentBadge({ state, partial }: { state: InstallmentState; partial?: boolean }) {
  return (
    <StatusPill tone={INST_TONE[state]}>
      {INST_LABEL[state]}
      {partial && state !== 'paid' ? ' · part paid' : ''}
    </StatusPill>
  );
}

export const REGISTRATION_LABEL: Record<RegistrationStatus, string> = {
  pending: 'Not applied yet',
  applied: 'Applied (at excise office)',
  received: 'Received at showroom',
  handed: 'Handed to customer',
};

const REG_TONE: Record<RegistrationStatus, string> = {
  pending: 'bg-destructive/10 text-destructive',
  applied: 'bg-warning/10 text-warning',
  received: 'bg-primary/10 text-primary',
  handed: 'bg-success/10 text-success',
};

export function RegistrationBadge({ status }: { status: RegistrationStatus }) {
  return (
    <StatusPill tone={REG_TONE[status]}>{REGISTRATION_LABEL[status]}</StatusPill>
  );
}

const CLAIM_TONE: Record<WarrantyClaimStatus, string> = {
  received: 'bg-warning/10 text-warning',
  with_supplier: 'bg-primary/10 text-primary',
  resolved: 'bg-success/10 text-success',
  rejected: 'bg-destructive/10 text-destructive',
  closed: 'bg-muted text-muted-foreground',
};

export function ClaimStatusBadge({ status }: { status: WarrantyClaimStatus }) {
  return <StatusPill tone={CLAIM_TONE[status]}>{CLAIM_STATUS_LABEL[status]}</StatusPill>;
}

export const ALL_BRANCHES = '__all__';

/** "All branches" or one branch. Reports and lists filter by it. */
export function BranchSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { branches } = useShowroom();
  if (branches.length <= 1) return null;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn('w-44', className)}>
        <SelectValue placeholder="Branch" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_BRANCHES}>All branches</SelectItem>
        {branches.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const inBranch = (rowBranch: string | undefined, filter: string) => filter === ALL_BRANCHES || !rowBranch || rowBranch === filter;

/** Labelled form field. */
export function Field({ label, children, hint, className, required }: { label: string; children: ReactNode; hint?: ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label className="text-[12.5px] font-medium text-foreground/80">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-xs leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Number input that keeps the typed text and reports a number. */
export function NumberInput({
  value,
  onChange,
  className,
  placeholder,
  min,
  step,
  disabled,
  autoFocus,
}: {
  value: number | string | undefined;
  onChange: (n: number) => void;
  className?: string;
  placeholder?: string;
  min?: number;
  step?: number;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      value={value === undefined || Number.isNaN(value) ? '' : value}
      min={min}
      step={step ?? 'any'}
      placeholder={placeholder}
      disabled={disabled}
      autoFocus={autoFocus}
      className={cn('tabular-nums', className)}
      onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      onWheel={(e) => (e.target as HTMLInputElement).blur()}
    />
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
      {icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground [&_svg]:h-6 [&_svg]:w-6">{icon}</div>
      )}
      <p className="text-[15px] font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-md text-[13.5px] text-muted-foreground">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
