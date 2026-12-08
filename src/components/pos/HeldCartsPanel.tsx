import { useMemo, useState } from 'react';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Clock, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { formatPKR } from '@/pages/Analytics';
import { SearchInput } from '@/components/common/SearchInput';
import { matchesSearch } from '@/lib/search';
import { lineGross } from '@/lib/quantity';
import type { HeldCart } from '@/types/pos';

const heldTotal = (held: HeldCart) => held.items.reduce((s, i) => s + lineGross(i.product.sellingPrice, i.quantity), 0);

export function HeldCartsPanel() {
  const { heldCarts, recallCart, deleteHeldCart } = useStore();
  const [search, setSearch] = useState('');

  const shown = useMemo(
    () =>
      heldCarts.filter((held) =>
        matchesSearch(search, held.note, Math.round(heldTotal(held)), ...held.items.map((i) => i.product.name))
      ),
    [heldCarts, search]
  );

  if (heldCarts.length === 0) return null;

  return (
    <div className="p-3 bg-accent/50 rounded-lg">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Clock className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium">Held Transactions</span>
        <Badge variant="secondary">{heldCarts.length}</Badge>
        {heldCarts.length > 1 && (
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search held bills (item, note, amount)"
            className="ml-auto w-full sm:w-72"
            resultCount={{ shown: shown.length, total: heldCarts.length }}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {shown.length === 0 && <p className="text-xs text-muted-foreground">No held bill matches this search.</p>}
        {shown.map((held) => (
          <div
            key={held.id}
            className="flex items-center gap-1 bg-card border rounded-md"
          >
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => recallCart(held.id)}
              title={held.items.map((i) => i.product.name).join(', ')}
            >
              {held.items.length} items • {formatPKR(heldTotal(held))}
              <span className="text-muted-foreground ml-1">
                ({formatDistanceToNow(new Date(held.heldAt), { addSuffix: true })})
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={() => deleteHeldCart(held.id)}
              title="Delete this held bill"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
