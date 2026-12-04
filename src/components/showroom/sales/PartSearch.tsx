import { useMemo, useState } from 'react';
import { Barcode } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { useShowroom } from '@/contexts/useShowroom';
import { rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { Part } from '@/types/showroom';

/** Scan a part's barcode / type its SKU and press Enter, or search by name and click. */
export function PartSearch({ onPick, placeholder = 'Scan barcode, SKU or search part name', className }: { onPick: (p: Part) => void; placeholder?: string; className?: string }) {
  const { data, derived } = useShowroom();
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const parts = useMemo(() => data.parts.filter((p) => !p.isDeleted && p.isActive !== false), [data.parts]);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return parts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(t) ||
          p.sku.toLowerCase().includes(t) ||
          (p.barcode || '').toLowerCase().includes(t) ||
          p.category.toLowerCase().includes(t)
      )
      .slice(0, 12);
  }, [q, parts]);

  const pick = (p: Part) => {
    onPick(p);
    setQ('');
  };

  const onEnter = () => {
    const t = q.trim().toLowerCase();
    if (!t) return;
    const exact = parts.find((p) => p.barcode?.toLowerCase() === t || p.sku.toLowerCase() === t);
    if (exact) return pick(exact);
    if (matches.length === 1) return pick(matches[0]);
    if (!matches.length) toast.error(`No part found for "${q.trim()}".`);
  };

  return (
    <div className={cn('relative', className)}>
      <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        placeholder={placeholder}
        className="pl-9"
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
        <div className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 shadow-lg">
          {matches.map((p) => {
            const qty = derived.partQty.get(p.id) || 0;
            return (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(p)}
                className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.sku}
                    {p.barcode ? ` · ${p.barcode}` : ''} · {p.category}
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs">
                  <div className="tabular-nums">{rs(p.salePrice)}</div>
                  <div className={cn('tabular-nums', qty <= 0 ? 'text-destructive' : qty <= p.minQty ? 'text-warning' : 'text-muted-foreground')}>{qty} in stock</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
