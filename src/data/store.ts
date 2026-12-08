/**
 * The showroom data held in memory together with everything worked out from it. Rows go in through
 * `applyRows`, which also brings the balances up to date for just those rows.
 */
import type { ShowroomData } from '@/types/showroom';
import { derive, deriveForDay, deriveNext, type Derived, type RowDelta } from '@/lib/showroom/derive';

type Row = { id: string; isDeleted?: boolean } & Record<string, unknown>;

export interface Store {
  data: ShowroomData;
  derived: Derived;
  /** Where each row sits in its table, per table. Made when first needed (see `warmPositions`). */
  positions: Map<string, Map<string, number>>;
}

/** A download this large (a new PC's first sync, a restored backup) is quicker worked out from nothing. */
const REBUILD_ABOVE = 5000;

export function openStore(data: ShowroomData, today: string): Store {
  const positions = new Map<string, Map<string, number>>();
  const holder = { positions };
  return { data, derived: derive(data, today, (table) => positionsOf(holder, data, table)), positions };
}

function positionsOf(store: { positions: Map<string, Map<string, number>> }, data: ShowroomData, table: string): Map<string, number> {
  let map = store.positions.get(table);
  if (!map) {
    const rows = ((data as unknown as Record<string, Row[]>)[table] || []) as Row[];
    map = new Map();
    for (let i = 0; i < rows.length; i++) map.set(rows[i].id, i);
    store.positions.set(table, map);
  }
  return map;
}

/**
 * Makes the row positions of one more table, so the first save after opening the app does not
 * have to. Returns false when all are made. Meant to be called while the app is idle.
 */
export function warmPositions(store: Store): boolean {
  for (const table of Object.keys(store.data)) {
    if (store.positions.has(table)) continue;
    positionsOf(store, store.data, table);
    return true;
  }
  return false;
}

/** Adds or replaces rows (by id). Returns the new store; unchanged tables keep their arrays. */
export function applyRows(store: Store, changes: Iterable<[string, Row[]]>, today: string): Store {
  const data = { ...store.data } as unknown as Record<string, Row[]>;
  const deltas: RowDelta[] = [];
  const copied = new Set<string>();
  for (const [table, rows] of changes) {
    if (!rows.length || !data[table]) continue;
    // Positions are read from the table as it was, before this change.
    const positions = positionsOf(store, store.data, table);
    if (!copied.has(table)) {
      data[table] = data[table].slice();
      copied.add(table);
    }
    const list = data[table];
    for (const row of rows) {
      const at = positions.get(row.id);
      if (at === undefined) {
        positions.set(row.id, list.length);
        deltas.push({ table, row, seq: list.length });
        list.push(row);
      } else {
        deltas.push({ table, old: list[at], row, seq: at });
        list[at] = row;
      }
    }
  }
  if (!deltas.length) return onDay(store, today);
  const next = data as unknown as ShowroomData;
  const holder = { positions: store.positions };
  const positions = (table: string) => positionsOf(holder, next, table);
  const derived =
    deltas.length > REBUILD_ABOVE ? derive(next, today, positions) : deriveForDay(deriveNext(store.derived, next, deltas, positions), today);
  return { data: next, derived, positions: store.positions };
}

/** The same store with due dates judged on `today` (installments become due or overdue at midnight). */
export function onDay(store: Store, today: string): Store {
  const derived = deriveForDay(store.derived, today);
  return derived === store.derived ? store : { ...store, derived };
}
