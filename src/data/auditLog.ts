/**
 * The activity log is read from this device's disk, a page at a time. It only ever grows, so it is
 * never loaded whole into memory: years of history cost nothing until someone opens it.
 */
import { useEffect, useState } from 'react';
import type { AuditEntry } from '@/types/showroom';
import { localDb } from './localDb';

const table = () => localDb.table_('audit_log');

// Screens showing the log re-read it when new entries are saved (here or from another PC).
let version = 0;
const listeners = new Set<() => void>();
export function auditChanged() {
  version++;
  for (const l of listeners) l();
}

function useAuditVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

const newestFirst = (a: AuditEntry, b: AuditEntry) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);

/** Entries about the given records (a sale and its receipts, a scooter ...), newest first. */
export async function auditFor(recordIds: string[], limit = 200): Promise<AuditEntry[]> {
  if (!recordIds.length) return [];
  const rows = (await table().where('recordId').anyOf(recordIds).toArray()) as unknown as AuditEntry[];
  return rows.filter((r) => !r.isDeleted).sort(newestFirst).slice(0, limit);
}

export interface AuditFilter {
  user?: string;
  entity?: string;
  action?: string;
  /** Local days (YYYY-MM-DD), inclusive. */
  from?: string;
  to?: string;
  /** Text looked for in the summary, record id and user name. */
  text?: string;
}

/** Start of a local day as the text an ISO time is compared with (works for any ISO spelling in UTC). */
function dayStart(day: string, addDays = 0): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + addDays).toISOString().slice(0, 19);
}

/** The newest `limit` entries that pass the filter, and whether there are more. */
export async function auditPage(f: AuditFilter, limit: number): Promise<{ rows: AuditEntry[]; more: boolean }> {
  const lo = f.from ? dayStart(f.from) : '';
  const hi = f.to ? dayStart(f.to, 1) : '￿';
  // Walk the index that narrows the most: one user's, one record type's or one action's entries by time.
  const lead: Array<[string, string | undefined]> = [['entity', f.entity], ['userName', f.user], ['action', f.action]];
  const by = lead.find(([, v]) => v);
  const range = by
    ? table().where(`[${by[0]}+at]`).between([by[1], lo], [by[1], hi], true, false)
    : table().where('at').between(lo, hi, true, false);
  const t = f.text?.trim().toLowerCase();
  const rows = (await range
    .reverse()
    .filter((raw) => {
      const e = raw as unknown as AuditEntry;
      if (e.isDeleted) return false;
      if (f.user && e.userName !== f.user) return false;
      if (f.entity && e.entity !== f.entity) return false;
      if (f.action && e.action !== f.action) return false;
      return !t || e.summary?.toLowerCase().includes(t) || e.recordId?.toLowerCase().includes(t) || e.userName?.toLowerCase().includes(t);
    })
    .limit(limit + 1)
    .toArray()) as unknown as AuditEntry[];
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

/** The users, record types and actions that appear in the log (for the filter lists). */
export async function auditFacets(): Promise<{ users: string[]; entities: string[]; actions: string[] }> {
  const keys = async (index: string) => ((await table().orderBy(index).uniqueKeys()) as unknown as string[]).filter((k) => typeof k === 'string' && k);
  const [users, entities, actions] = await Promise.all([keys('userName'), keys('entity'), keys('action')]);
  return { users, entities, actions };
}

/** Runs a read of the log and keeps it fresh. `key` says when to read again (the filter, as text). */
export function useAudit<T>(read: () => Promise<T>, key: string, empty: T): { value: T; loading: boolean } {
  const v = useAuditVersion();
  const [state, setState] = useState<{ value: T; loading: boolean }>({ value: empty, loading: true });
  useEffect(() => {
    let cancelled = false;
    read()
      .then((value) => {
        if (!cancelled) setState({ value, loading: false });
      })
      .catch((err) => {
        console.error('Could not read the activity log', err);
        if (!cancelled) setState({ value: empty, loading: false });
      });
    return () => {
      cancelled = true;
    };
    // `read` and `empty` are new on every draw: `key` is what says the question changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, v]);
  return state;
}
