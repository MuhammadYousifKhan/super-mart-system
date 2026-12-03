import { useMemo, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { useShowroom } from '@/contexts/useShowroom';
import { UNIT_STATUS_LABEL, unitStatusOf } from '@/lib/showroom/derive';
import { normSerial, rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { ScooterUnit, UnitStatus } from '@/types/showroom';
import { UnitStatusBadge } from './common';

/**
 * Scan (QR sticker or barcode scanner types the chassis number + Enter) or type a chassis/motor
 * number. Exact match on Enter picks the scooter; typing shows matching scooters to click.
 */
export function UnitScanInput({
  onSelect,
  statuses = ['in_stock'],
  modelId,
  placeholder = 'Scan QR or type chassis / motor number',
  autoFocus,
  className,
  excludeIds = [],
}: {
  onSelect: (u: ScooterUnit) => void;
  statuses?: UnitStatus[];
  modelId?: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  excludeIds?: string[];
}) {
  const { data, derived } = useShowroom();
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const allowed = (u: ScooterUnit) => statuses.includes(u.status) && (!modelId || u.modelId === modelId) && !excludeIds.includes(u.id);

  const matches = useMemo(() => {
    const t = normSerial(q);
    if (t.length < 2) return [];
    return data.units
      .filter((u) => !u.isDeleted && allowed(u))
      .filter((u) => {
        const m = derived.modelById.get(u.modelId);
        return (
          u.chassisNo.includes(t) ||
          u.motorNo.includes(t) ||
          u.batterySerials.some((b) => b.includes(t)) ||
          (m && `${m.brand} ${m.name}`.toUpperCase().includes(t)) ||
          u.color.toUpperCase().includes(t)
        );
      })
      .slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data.units, derived.modelById, statuses.join(','), modelId, excludeIds.join(',')]);

  const pick = (u: ScooterUnit) => {
    onSelect(u);
    setQ('');
  };

  const onEnter = () => {
    const t = normSerial(q);
    if (!t) return;
    const u = derived.unitByNumber.get(t);
    if (u) {
      if (!allowed(u)) {
        toast.error(`Scooter ${u.chassisNo} is ${UNIT_STATUS_LABEL[unitStatusOf(u, derived)].toLowerCase()}.`);
        return;
      }
      pick(u);
      return;
    }
    if (matches.length === 1) pick(matches[0]);
    else if (!matches.length) toast.error(`No scooter with number ${t}.`);
  };

  return (
    <div className={cn('relative', className)}>
      <ScanLine className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={q}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="pl-9 font-mono uppercase placeholder:font-sans placeholder:normal-case"
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onEnter();
          }
        }}
      />
      {focused && matches.length > 0 && (
        <div className="absolute z-50 mt-1 max-h-80 w-full overflow-auto rounded-md border bg-popover p-1 shadow-lg">
          {matches.map((u) => {
            const m = derived.modelById.get(u.modelId);
            return (
              <button
                key={u.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(u)}
                className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">
                    {m ? `${m.brand} ${m.name}` : 'Scooter'} · {u.color}
                    {u.condition === 'used' && <span className="text-warning"> · used</span>}
                  </div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    CH {u.chassisNo} · MT {u.motorNo}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-xs tabular-nums">{rs(u.salePrice)}</span>
                  <UnitStatusBadge status={unitStatusOf(u, derived)} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
