import { supabase } from '@/lib/supabase';
import { TABLE_BY_NAME, toColumn, SHOWROOM_SCHEMA_VERSION } from './schema';
import { localDb, type OutboxItem } from './localDb';

/** The cloud database is used only when the Supabase URL is set in .env. */
export const CLOUD_ENABLED = !!import.meta.env.VITE_SUPABASE_URL && !!import.meta.env.VITE_SUPABASE_ANON_KEY;

type Row = Record<string, unknown>;

/** App row (camelCase) -> database row (snake_case), only the columns the table has. */
export function toDbRow(table: string, row: Row): Row {
  const def = TABLE_BY_NAME[table];
  const out: Row = {};
  for (const col of def.columns) {
    const v = row[col.field];
    const empty = v === undefined || (v === '' && col.type !== 'text');
    out[toColumn(col.field)] = empty ? null : v;
  }
  return out;
}

/** Database row (snake_case) -> app row (camelCase). Nulls are dropped so optional fields stay optional. */
export function fromDbRow(table: string, dbRow: Row): Row {
  const def = TABLE_BY_NAME[table];
  const out: Row = {};
  for (const col of def.columns) {
    let v = dbRow[toColumn(col.field)];
    if (v === null || v === undefined) continue;
    if ((col.type === 'numeric' || col.type === 'integer') && typeof v === 'string') v = Number(v);
    out[col.field] = v;
  }
  return out;
}

export function errorText(error: unknown): string {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;
  const e = error as { message?: string; details?: string; hint?: string; code?: string };
  return [e.message, e.details, e.hint].filter(Boolean).join(' ') || JSON.stringify(error);
}

/** Network trouble (worth retrying) rather than the server refusing the change. */
export function isTransientError(error: unknown): boolean {
  const text = errorText(error).toLowerCase();
  const code = (error as { code?: string })?.code || '';
  return (
    /failed to fetch|network|timed out|timeout|abort|load failed|econn|socket|503|502|504|gateway/.test(text) ||
    code === 'PGRST301' // JWT expired: the session refreshes and the retry succeeds
  );
}

export type ServerState = 'ready' | 'needs-setup' | 'unreachable';

/** Is the database set up (SHOWROOM_SETUP.sql run) and reachable? */
export async function checkServer(): Promise<ServerState> {
  const { data, error } = await supabase.rpc('showroom_schema_version');
  if (error) {
    if (isTransientError(error)) return 'unreachable';
    return 'needs-setup';
  }
  return Number(data) >= SHOWROOM_SCHEMA_VERSION ? 'ready' : 'needs-setup';
}

const PUSH_BATCH = 200;

export interface PushResult {
  pushed: number;
  failed: number;
  /** Stopped early because the network or server was unavailable. */
  offline: boolean;
  lastError?: string;
}

async function upsertRows(table: string, rows: Row[]) {
  const def = TABLE_BY_NAME[table];
  const dbRows = rows.map((r) => toDbRow(table, r));
  return supabase
    .from(table)
    .upsert(dbRows, def.insertOnly ? { onConflict: 'id', ignoreDuplicates: true } : { onConflict: 'id' });
}

/**
 * Uploads waiting changes, oldest first. Only the newest copy of each row is sent. A change the
 * server refuses (e.g. a chassis number another PC already used) is marked failed and kept, so
 * nothing is lost and the user can see why.
 */
export async function pushOutbox(): Promise<PushResult> {
  const result: PushResult = { pushed: 0, failed: 0, offline: false };
  for (;;) {
    const items = (await localDb.outbox.orderBy('seq').limit(PUSH_BATCH).toArray()).filter((i) => !i.failed);
    if (items.length === 0) break;

    const byTable = new Map<string, Map<string, OutboxItem[]>>();
    for (const item of items) {
      if (!byTable.has(item.table)) byTable.set(item.table, new Map());
      const rows = byTable.get(item.table)!;
      if (!rows.has(item.rowId)) rows.set(item.rowId, []);
      rows.get(item.rowId)!.push(item);
    }

    for (const [table, rowsById] of byTable) {
      const groups = [...rowsById.values()];
      const latest = groups.map((g) => g[g.length - 1].row);
      const { error } = await upsertRows(table, latest);
      if (!error) {
        await localDb.outbox.bulkDelete(groups.flat().map((i) => i.seq!));
        result.pushed += groups.length;
        continue;
      }
      if (isTransientError(error)) {
        result.offline = true;
        result.lastError = errorText(error);
        return result;
      }
      // The batch was refused: send rows one at a time so only the bad one is held back.
      for (const g of groups) {
        const row = g[g.length - 1].row;
        const single = await upsertRows(table, [row]);
        if (!single.error) {
          await localDb.outbox.bulkDelete(g.map((i) => i.seq!));
          result.pushed += 1;
        } else if (isTransientError(single.error)) {
          result.offline = true;
          result.lastError = errorText(single.error);
          return result;
        } else {
          const message = errorText(single.error);
          await localDb.outbox.bulkUpdate(
            g.map((i) => ({ key: i.seq!, changes: { failed: true, attempts: i.attempts + 1, lastError: message } }))
          );
          result.failed += 1;
          result.lastError = message;
        }
      }
    }
  }
  return result;
}

/** Puts a failed change back in the queue (after the cause was fixed on the server). */
export async function retryFailed(): Promise<void> {
  const failed = await localDb.outbox.filter((i) => !!i.failed).toArray();
  await localDb.outbox.bulkUpdate(failed.map((i) => ({ key: i.seq!, changes: { failed: false } })));
}

/** Drops a change the server will never accept. The local copy is replaced at the next download. */
export async function discardOutboxItem(seq: number): Promise<void> {
  await localDb.outbox.delete(seq);
}

const PULL_PAGE = 1000;

/** Downloads rows changed since `since` (server time). Returns app rows and the newest updatedAt. */
export async function pullTable(table: string, since?: string): Promise<{ rows: Row[]; maxUpdatedAt?: string }> {
  const rows: Row[] = [];
  let maxUpdatedAt = since;
  // Look back a little: rows saved in the same second on another PC are not missed.
  const from = since ? new Date(new Date(since).getTime() - 5000).toISOString() : undefined;
  for (let page = 0; ; page++) {
    let query = supabase.from(table).select('*').order('updated_at', { ascending: true }).order('id', { ascending: true });
    if (from) query = query.gt('updated_at', from);
    const { data, error } = await query.range(page * PULL_PAGE, page * PULL_PAGE + PULL_PAGE - 1);
    if (error) throw error;
    for (const dbRow of data || []) {
      const row = fromDbRow(table, dbRow as Row);
      rows.push(row);
      const u = String(row.updatedAt || '');
      if (!maxUpdatedAt || u > maxUpdatedAt) maxUpdatedAt = u;
    }
    if (!data || data.length < PULL_PAGE) break;
  }
  return { rows, maxUpdatedAt };
}

/** Photos and documents of one record, from the cloud. */
export async function pullAttachments(ownerType: string, ownerId: string): Promise<Row[]> {
  const { data, error } = await supabase
    .from('attachments')
    .select('*')
    .eq('owner_type', ownerType)
    .eq('owner_id', ownerId);
  if (error) throw error;
  return (data || []).map((r) => fromDbRow('attachments', r as Row));
}
