import Dexie, { type Table } from 'dexie';
import { TABLES } from './schema';

/** A change waiting to be uploaded to the cloud database. */
export interface OutboxItem {
  seq?: number;
  table: string;
  rowId: string;
  row: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
  /** Set when the server rejected the change (not a network problem). */
  failed?: boolean;
}

export interface MetaItem {
  key: string;
  value: unknown;
}

type AnyRow = { id: string } & Record<string, unknown>;

/**
 * One local database per backend: demo/local-mode data never mixes with a cloud project's data,
 * and two Supabase projects used in the same browser stay apart.
 */
function localDbName(): string {
  const url = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
  if (!url) return 'ScooterShowroomPOS';
  const ref = url.replace(/^https?:\/\//, '').split('.')[0].replace(/[^a-z0-9-]/gi, '') || 'cloud';
  return `ScooterShowroomPOS-${ref}`;
}

/**
 * The copy of all showroom data kept on this device (IndexedDB). The app reads and writes here
 * first, so it keeps working without internet; the sync engine uploads the outbox when online.
 */
class ShowroomLocalDb extends Dexie {
  outbox!: Table<OutboxItem, number>;
  meta!: Table<MetaItem, string>;

  constructor() {
    super(localDbName());
    const stores: Record<string, string> = {};
    for (const t of TABLES) {
      stores[t.name] = t.name === 'attachments' ? 'id, [ownerType+ownerId]' : 'id';
    }
    stores.outbox = '++seq, table, rowId';
    stores.meta = 'key';
    this.version(1).stores(stores);
  }

  table_(name: string): Table<AnyRow, string> {
    return this.table(name) as Table<AnyRow, string>;
  }
}

export const localDb = new ShowroomLocalDb();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const item = await localDb.meta.get(key);
  return item?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await localDb.meta.put({ key, value });
}
