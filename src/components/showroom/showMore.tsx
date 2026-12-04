import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

const PAGE_SIZE = 200;

/**
 * Long lists draw the first rows only, with a "Show more" button for the rest: a screen with
 * thousands of table rows is slow to open, scroll and type on. Totals, search, printing and Excel
 * still use the full list; only what is drawn on screen is limited.
 */
export function useShowMore<T>(rows: T[], pageSize = PAGE_SIZE): { visible: T[]; more: ReactNode } {
  const [limit, setLimit] = useState(pageSize);
  const visible = useMemo(() => (rows.length > limit ? rows.slice(0, limit) : rows), [rows, limit]);
  const hidden = rows.length - visible.length;
  const more =
    hidden > 0 ? (
      <div className="border-t p-3 text-center">
        <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + pageSize)}>
          Show more ({hidden} more)
        </Button>
      </div>
    ) : null;
  return { visible, more };
}

/** The same, for places where a hook cannot be used (a table drawn by a helper function). */
export function ShowMore<T>({ rows, children }: { rows: T[]; children: (visible: T[], more: ReactNode) => ReactNode }) {
  const { visible, more } = useShowMore(rows);
  return <>{children(visible, more)}</>;
}
