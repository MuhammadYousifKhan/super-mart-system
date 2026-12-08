/**
 * Quick start: a copy of the in-memory tables kept as a few large blocks of text.
 *
 * Reading years of data row by row from IndexedDB is the slowest part of opening the app
 * (about 4 seconds per 360,000 rows in Electron); the same rows read as blocks take under one
 * second. The tables themselves stay the true record: the snapshot is only a faster way to read
 * them, and every row saved after it is listed in a journal (table and id) and read again from
 * its table when the app opens. Without a valid snapshot the app reads the tables as before.
 *
 * The snapshot is rewritten in the background, a block at a time while the app is idle, when
 * there is none or when many rows changed since the last one.
 */
import type { ShowroomData } from '@/types/showroom';
import { emptyData } from './defaults';
import { localDb, getMeta } from './localDb';
import { MEMORY_TABLES } from './schema';

type Row = { id: string } & Record<string, unknown>;

const FORMAT = 1;
const BLOCK_ROWS = 20000;
/** The snapshot is written again once this many rows changed since the last one. */
const REWRITE_AFTER = 3000;

interface SnapshotMeta {
  format: number;
  /** Which writing of the snapshot this is: its blocks are keyed with it. */
  gen: number;
  /** Blocks per table. */
  tables: Record<string, number>;
  writtenAt: string;
}

const blockKey = (gen: number, table: string, i: number) => `${String(gen).padStart(9, '0')}:${table}:${i}`;

/** Tables held in memory, read the slow way (row by row). */
async function readTables(): Promise<ShowroomData> {
  const loaded = emptyData() as unknown as Record<string, Row[]>;
  const tables = MEMORY_TABLES.map((t) => localDb.table_(t));
  const results = await localDb.transaction('r', tables, () => Promise.all(tables.map((tb) => tb.toArray())));
  MEMORY_TABLES.forEach((t, i) => {
    loaded[t] = results[i] as Row[];
  });
  return loaded as unknown as ShowroomData;
}

/** The snapshot plus the rows saved since, or undefined when there is no usable snapshot. */
async function readSnapshot(): Promise<{ data: ShowroomData; changed: number } | undefined> {
  const meta = await getMeta<SnapshotMeta>('snapshot');
  if (!meta || meta.format !== FORMAT || MEMORY_TABLES.some((t) => typeof meta.tables?.[t] !== 'number')) return undefined;
  const keys = MEMORY_TABLES.flatMap((t) => Array.from({ length: meta.tables[t] }, (_, i) => blockKey(meta.gen, t, i)));
  const [texts, journal] = await localDb.transaction('r', [localDb.snapshot, localDb.journal], () =>
    Promise.all([localDb.snapshot.bulkGet(keys), localDb.journal.toArray()])
  );
  if (texts.some((x) => typeof x !== 'string')) return undefined;

  const data = emptyData() as unknown as Record<string, Row[]>;
  let k = 0;
  for (const t of MEMORY_TABLES) {
    const rows: Row[] = [];
    for (let i = 0; i < meta.tables[t]; i++) for (const r of JSON.parse(texts[k++] as string) as Row[]) rows.push(r);
    data[t] = rows;
  }

  // Rows saved after the snapshot: read again from their tables (the true record).
  const idsByTable = new Map<string, Set<string>>();
  for (const j of journal) {
    if (!data[j.table]) continue;
    if (!idsByTable.has(j.table)) idsByTable.set(j.table, new Set());
    idsByTable.get(j.table)!.add(j.id);
  }
  if (idsByTable.size) {
    const tables = [...idsByTable.keys()];
    const fresh = await localDb.transaction('r', tables.map((t) => localDb.table_(t)), () =>
      Promise.all(tables.map((t) => localDb.table_(t).bulkGet([...idsByTable.get(t)!])))
    );
    tables.forEach((t, n) => {
      const list = data[t];
      const at = new Map(list.map((r, i) => [r.id, i]));
      for (const row of fresh[n]) {
        if (!row) continue;
        const i = at.get(row.id);
        if (i === undefined) {
          at.set(row.id, list.length);
          list.push(row as Row);
        } else list[i] = row as Row;
      }
    });
  }
  return { data: data as unknown as ShowroomData, changed: journal.length };
}

/** Whether the next snapshot should be written (none yet, or many rows changed since). */
let rewriteDue = true;

/** Reads the in-memory tables: from the snapshot when there is a good one, otherwise row by row. */
export async function loadData(): Promise<ShowroomData> {
  try {
    const snap = await readSnapshot();
    if (snap) {
      rewriteDue = snap.changed > REWRITE_AFTER;
      return snap.data;
    }
  } catch (err) {
    console.warn('Quick-start copy could not be read; reading the tables instead.', err);
  }
  rewriteDue = true;
  return readTables();
}

/** Rows saved in a write transaction that includes `localDb.journal`: listed for the next start. */
export function journalRows(changes: Iterable<[string, Array<{ id: string }>]>) {
  const items: Array<{ table: string; id: string }> = [];
  for (const [table, rows] of changes) {
    if (!MEMORY_TABLES.includes(table)) continue;
    for (const r of rows) items.push({ table, id: r.id });
  }
  return items.length ? localDb.journal.bulkAdd(items) : Promise.resolve();
}

/*
 * A save that failed leaves rows in memory that are not on disk. A snapshot written from memory
 * would then keep rows the tables do not have, so none is written until the app is opened again.
 */
let blocked = false;
export function blockSnapshot() {
  blocked = true;
}

let writing = false;

/**
 * Writes a new snapshot if one is due, a block at a time when the app is idle. `current` gives the
 * data in memory; `idle` waits for an idle moment; `stop` says when to give up (app closing).
 */
export async function writeSnapshotIfDue(current: () => ShowroomData, idle: () => Promise<void>, stop: () => boolean): Promise<void> {
  if (blocked || writing) return;
  if (!rewriteDue && (await localDb.journal.count()) <= REWRITE_AFTER) return;
  writing = true;
  try {
    // The journal position is read first, then the data: every journal entry up to it is then in
    // the data taken (memory is updated before the disk). Entries after it are kept and read again.
    const upTo = ((await localDb.journal.orderBy('seq').lastKey()) as number | undefined) ?? 0;
    const data = current() as unknown as Record<string, Row[]>;
    const meta = await getMeta<SnapshotMeta>('snapshot');
    const gen = (meta?.gen || 0) + 1;
    const tables: Record<string, number> = {};
    const keys: string[] = [];
    for (const t of MEMORY_TABLES) {
      const rows = data[t] || [];
      const blocks = Math.ceil(rows.length / BLOCK_ROWS);
      tables[t] = blocks;
      for (let i = 0; i < blocks; i++) {
        await idle();
        if (blocked || stop()) return;
        const key = blockKey(gen, t, i);
        await localDb.snapshot.put(JSON.stringify(rows.slice(i * BLOCK_ROWS, (i + 1) * BLOCK_ROWS)), key);
        keys.push(key);
      }
    }
    if (blocked || stop()) return;
    // Switch to the new snapshot, drop the old one and the journal it covers, all at once.
    await localDb.transaction('rw', [localDb.snapshot, localDb.journal, localDb.meta], async () => {
      await localDb.meta.put({ key: 'snapshot', value: { format: FORMAT, gen, tables, writtenAt: new Date().toISOString() } satisfies SnapshotMeta });
      await localDb.journal.where('seq').belowOrEqual(upTo).delete();
      const keep = new Set(keys);
      const old = ((await localDb.snapshot.toCollection().primaryKeys()) as string[]).filter((k) => !keep.has(k));
      if (old.length) await localDb.snapshot.bulkDelete(old);
    });
    rewriteDue = false;
  } catch (err) {
    console.warn('Quick-start copy not written', err);
  } finally {
    writing = false;
  }
}
