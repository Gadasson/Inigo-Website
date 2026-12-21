/**
 * Shared list-status helpers for Studio challenges and recipes.
 * Both types use the same lifecycle: draft, pending review, approved, archived.
 * Archived wins over the current version status.
 */

export type CreatorLibraryStatus = 'draft' | 'pending_review' | 'approved' | 'archived';

export type CreatorLibraryStatusFilter = 'all' | CreatorLibraryStatus;

export const CREATOR_LIBRARY_STATUS_FILTERS: readonly CreatorLibraryStatusFilter[] = [
  'all',
  'draft',
  'pending_review',
  'approved',
  'archived',
];

export function creatorLibraryListStatus(row: {
  archived_at?: string | null;
  status?: string | null;
}): CreatorLibraryStatus {
  if (row.archived_at) return 'archived';
  if (row.status === 'pending_review' || row.status === 'approved' || row.status === 'draft') {
    return row.status;
  }
  return 'draft';
}

export function matchesCreatorLibraryFilter(
  row: { archived_at?: string | null; status?: string | null },
  filter: CreatorLibraryStatusFilter,
): boolean {
  if (filter === 'all') return true;
  return creatorLibraryListStatus(row) === filter;
}

export function countCreatorLibraryFilters(
  rows: readonly { archived_at?: string | null; status?: string | null }[],
): Record<CreatorLibraryStatusFilter, number> {
  const counts: Record<CreatorLibraryStatusFilter, number> = {
    all: rows.length,
    draft: 0,
    pending_review: 0,
    approved: 0,
    archived: 0,
  };
  for (const row of rows) {
    counts[creatorLibraryListStatus(row)] += 1;
  }
  return counts;
}
