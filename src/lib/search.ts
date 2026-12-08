/**
 * Whether every word typed in a search box appears somewhere in the given fields (case
 * insensitive), so "ali 0300" finds Ali with a phone number starting 0300.
 */
export function matchesSearch(query: string, ...fields: Array<string | number | undefined | null>): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields
    .filter((f) => f !== undefined && f !== null && f !== '')
    .map((f) => String(f).toLowerCase())
    .join(' ');
  return words.every((w) => haystack.includes(w));
}
