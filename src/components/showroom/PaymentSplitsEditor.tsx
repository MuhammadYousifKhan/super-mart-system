import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useShowroom } from '@/contexts/useShowroom';
import { PAYMENT_METHOD_LABEL } from '@/lib/showroom/derive';
import { round2, rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { Account, PaymentMethod, PaymentSplit } from '@/types/showroom';
import { NumberInput } from './common';

const METHODS: PaymentMethod[] = ['cash', 'bank', 'jazzcash', 'easypaisa', 'cheque'];

/** Accounts that fit a payment method: cash -> cash accounts, bank/cheque -> banks, wallets by name. */
export function accountsFor(method: PaymentMethod, accounts: Account[]): Account[] {
  if (method === 'cash') return accounts.filter((a) => a.type === 'cash');
  if (method === 'bank' || method === 'cheque') return accounts.filter((a) => a.type === 'bank');
  const wallets = accounts.filter((a) => a.type === 'wallet');
  const named = wallets.filter((a) => a.name.toLowerCase().replace(/\s/g, '').includes(method));
  return named.length ? [...named, ...wallets.filter((a) => !named.includes(a))] : wallets;
}

export function defaultSplit(accounts: Account[], amount = 0, method: PaymentMethod = 'cash'): PaymentSplit {
  const acc = accountsFor(method, accounts)[0] || accounts[0];
  return { method, accountId: acc?.id || '', amount };
}

export const splitsTotal = (splits: PaymentSplit[]) => round2(splits.reduce((t, s) => t + (Number(s.amount) || 0), 0));

/**
 * How the money was paid: one or more rows (cash, bank transfer, JazzCash, Easypaisa, cheque),
 * each into an account. `target` shows what is expected and offers to fill the rest.
 */
export function PaymentSplitsEditor({
  value,
  onChange,
  target,
  disabled,
  compact,
}: {
  value: PaymentSplit[];
  onChange: (v: PaymentSplit[]) => void;
  target?: number;
  disabled?: boolean;
  compact?: boolean;
}) {
  const { accounts } = useShowroom();
  const total = splitsTotal(value);
  const diff = target === undefined ? 0 : round2(target - total);

  const update = (i: number, patch: Partial<PaymentSplit>) => {
    const next = value.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    if (patch.method) {
      const fits = accountsFor(patch.method, accounts);
      if (!fits.some((a) => a.id === next[i].accountId)) next[i].accountId = fits[0]?.id || '';
    }
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {value.map((s, i) => {
        const options = accountsFor(s.method, accounts);
        return (
          <div
            key={i}
            className={cn(
              'grid gap-2 [&>*]:min-w-0',
              compact ? 'grid-cols-2 rounded-lg border bg-muted/30 p-2' : 'grid-cols-2 md:grid-cols-[140px_1fr_140px_1fr_auto]'
            )}
          >
            <Select value={s.method} onValueChange={(v) => update(i, { method: v as PaymentMethod })} disabled={disabled}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {PAYMENT_METHOD_LABEL[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={s.accountId} onValueChange={(v) => update(i, { accountId: v })} disabled={disabled}>
              <SelectTrigger>
                <SelectValue placeholder={options.length ? 'Account' : 'No account: add one in Settings'} />
              </SelectTrigger>
              <SelectContent>
                {options.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Compact (narrow panels): amount, reference and remove share a second row. */}
            <div className={compact ? 'col-span-2 flex gap-2 [&>*]:min-w-0' : 'contents'}>
              <NumberInput
                value={s.amount || ''}
                onChange={(n) => update(i, { amount: n })}
                placeholder="Amount"
                min={0}
                disabled={disabled}
                className={compact ? 'flex-1 font-semibold' : undefined}
              />
              {(!compact || s.method !== 'cash') && (
                <Input
                  value={s.reference || ''}
                  onChange={(e) => update(i, { reference: e.target.value })}
                  placeholder={s.method === 'cheque' ? 'Cheque no.' : s.method === 'cash' ? 'Note (optional)' : 'Transaction ID'}
                  disabled={disabled}
                  className={compact ? 'flex-1' : undefined}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0"
                disabled={disabled || value.length <= 1}
                onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                title="Remove"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onChange([...value, defaultSplit(accounts, diff > 0 ? diff : 0, value.some((v) => v.method === 'cash') ? 'bank' : 'cash')])}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Add another method
        </Button>
        <div className="flex items-center gap-3">
          <span>
            Total: <b className="tabular-nums">{rs(total)}</b>
          </span>
          {target !== undefined && Math.abs(diff) > 0.009 && (
            <>
              <span className={cn('tabular-nums', diff > 0 ? 'text-warning' : 'text-destructive')}>
                {diff > 0 ? `${rs(diff)} short` : `${rs(-diff)} over`}
              </span>
              {value.length > 0 && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  disabled={disabled}
                  onClick={() => {
                    const last = value.length - 1;
                    update(last, { amount: round2((Number(value[last].amount) || 0) + diff) });
                  }}
                >
                  Make it {rs(target)}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
