import type { ReactNode } from 'react';
import type { AuditEntry } from '@/types/showroom';
import { auditFor, useAudit } from '@/data/auditLog';

const NONE: AuditEntry[] = [];

/** The activity log of some records (a sale and its receipts, a scooter ...), read from disk, newest first. */
export function RecordActivity({ ids, limit = 200, children }: { ids: Array<string | undefined>; limit?: number; children: (activity: AuditEntry[]) => ReactNode }) {
  const list = ids.filter((x): x is string => !!x);
  const { value } = useAudit(() => auditFor(list, limit), `${limit}|${list.join(',')}`, NONE);
  return <>{children(value)}</>;
}
