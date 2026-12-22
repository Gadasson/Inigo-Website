/**
 * Phase 4B editorial lifecycle helpers.
 * Mutation permissions come from server permitted_actions, never from status alone.
 * review_status remains the application-lifecycle label.
 */

import type {
  ContentReviewPermissions,
  ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';

export const EDITORIAL_STATUSES = [
  'draft',
  'pending_review',
  'in_review',
  'changes_requested',
  'resubmitted',
  'live',
  'rejected',
] as const;

export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number] | string;

export const EDITORIAL_QUEUE_AWAITING = 'awaiting_review';

export const EDITORIAL_QUEUE_FILTERS = [
  EDITORIAL_QUEUE_AWAITING,
  'pending_review',
  'in_review',
  'resubmitted',
  'changes_requested',
  'rejected',
  'live',
  'draft',
] as const;

export const LIFECYCLE_QUEUE_FILTERS = [
  'offline',
  'archived',
  'coming_soon',
  'unavailable',
] as const;

export const CONTENT_REVIEW_LIFECYCLE_ERROR_CODES = [
  'validation_failed',
  'confirmation_required',
  'permission_denied',
  'not_found',
  'stale_session_revision',
  'lifecycle_not_eligible',
  'already_rejected',
  'flow_reconfirmation_required',
] as const;

export type ContentReviewEditorialSummary = {
  editorial_status: string | null;
  review_round: number | null;
  original_submitted_at: string | null;
  latest_submitted_at: string | null;
  review_started_at: string | null;
  last_reviewer_user_id: number | null;
  last_reviewer_display_name: string | null;
  flow_reconfirmation_required: boolean;
  creator_feedback: { message: string; at: string | null } | null;
  permitted_actions: {
    start_review: boolean;
    request_changes: boolean;
    reject: boolean;
    publish: boolean;
    add_note: boolean;
    edit_editorial_metadata: boolean;
  };
};

export type ContentReviewEditorialNote = {
  id: number;
  author_user_id: number | null;
  author_display_name: string | null;
  review_round: number | null;
  body: string;
  created_at: string | null;
};

export type ContentReviewHistoryEvent = {
  source: string | null;
  kind: string;
  actor_user_id: number | null;
  actor_display_name: string | null;
  review_round: number | null;
  message: string;
  created_at: string | null;
};

export type CreatorEditorialSummary = {
  editorial_status: string | null;
  review_round: number | null;
  feedback: string | null;
  feedback_at: string | null;
  can_edit: boolean;
  can_resubmit: boolean;
  history: Array<{
    kind: string;
    review_round: number | null;
    message: string;
    created_at: string | null;
  }>;
};

export function emptyEditorialSummary(): ContentReviewEditorialSummary {
  return {
    editorial_status: null,
    review_round: null,
    original_submitted_at: null,
    latest_submitted_at: null,
    review_started_at: null,
    last_reviewer_user_id: null,
    last_reviewer_display_name: null,
    flow_reconfirmation_required: false,
    creator_feedback: null,
    permitted_actions: {
      start_review: false,
      request_changes: false,
      reject: false,
      publish: false,
      add_note: false,
      edit_editorial_metadata: false,
    },
  };
}

export function hasPhase4BEditorialContract(
  editorial: ContentReviewEditorialSummary | null | undefined,
  editorialStatus?: string | null,
): boolean {
  return Boolean(editorial?.editorial_status || editorialStatus);
}

export function editorialStatusLabelKey(status: string | null | undefined): string {
  switch (status) {
    case 'draft':
      return 'editorialStatus.draft';
    case 'pending_review':
      return 'editorialStatus.pendingReview';
    case 'in_review':
      return 'editorialStatus.inReview';
    case 'changes_requested':
      return 'editorialStatus.changesRequested';
    case 'resubmitted':
      return 'editorialStatus.resubmitted';
    case 'live':
      return 'editorialStatus.live';
    case 'rejected':
      return 'editorialStatus.rejected';
    case EDITORIAL_QUEUE_AWAITING:
      return 'editorialStatus.awaitingReview';
    default:
      return 'editorialStatus.unknown';
  }
}

export function editorialQueueFilterLabelKey(filter: string): string {
  switch (filter) {
    case EDITORIAL_QUEUE_AWAITING:
      return 'queueFilters.awaitingReview';
    case 'pending_review':
      return 'queueFilters.pendingReview';
    case 'in_review':
      return 'queueFilters.inReview';
    case 'resubmitted':
      return 'queueFilters.resubmitted';
    case 'changes_requested':
      return 'queueFilters.changesRequested';
    case 'rejected':
      return 'queueFilters.rejected';
    case 'live':
      return 'queueFilters.live';
    case 'draft':
      return 'queueFilters.draft';
    case 'offline':
      return 'status.offline';
    case 'archived':
      return 'status.archived';
    case 'coming_soon':
      return 'status.comingSoon';
    case 'unavailable':
      return 'status.unavailable';
    default:
      return 'editorialStatus.unknown';
  }
}

export function isActiveEditorialReview(status: string | null | undefined): boolean {
  return status === 'pending_review' || status === 'in_review' || status === 'resubmitted';
}

export function editorialAllowsReviewerMutations(options: {
  editorialStatus?: string | null;
  reviewStatus?: string | null;
}): boolean {
  if (options.editorialStatus) return isActiveEditorialReview(options.editorialStatus);
  return options.reviewStatus === 'pending_review';
}

export function canStartReview(
  permissions: ContentReviewPermissions | null | undefined,
  editorial: ContentReviewEditorialSummary | null | undefined,
): boolean {
  if (editorial?.permitted_actions.start_review === true) return true;
  if (permissions?.permitted_actions.start_review !== true) return false;
  return (
    editorial?.editorial_status === 'pending_review' || editorial?.editorial_status === 'resubmitted'
  );
}

export function canRequestChanges(
  permissions: ContentReviewPermissions | null | undefined,
  editorial: ContentReviewEditorialSummary | null | undefined,
): boolean {
  if (editorial?.permitted_actions.request_changes === true) return true;
  return (
    permissions?.permitted_actions.request_changes === true &&
    isActiveEditorialReview(editorial?.editorial_status)
  );
}

export function canRejectSession(
  permissions: ContentReviewPermissions | null | undefined,
  editorial: ContentReviewEditorialSummary | null | undefined,
): boolean {
  if (editorial?.permitted_actions.reject === true) return true;
  return (
    permissions?.permitted_actions.reject === true &&
    isActiveEditorialReview(editorial?.editorial_status)
  );
}

export function canAddEditorialNote(
  permissions: ContentReviewPermissions | null | undefined,
  editorial: ContentReviewEditorialSummary | null | undefined,
): boolean {
  return (
    editorial?.permitted_actions.add_note === true ||
    permissions?.permitted_actions.add_note === true
  );
}

export function publicationBlockedByEditorial(
  editorialStatus: string | null | undefined,
): boolean {
  return editorialStatus === 'changes_requested' || editorialStatus === 'rejected';
}

export function latestCreatorResponse(
  history: ContentReviewHistoryEvent[] | CreatorEditorialSummary['history'] | null | undefined,
): string | null {
  if (!history) return null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index];
    if (event.kind === 'resubmitted' && event.message.trim()) return event.message.trim();
  }
  return null;
}

export function historyEventLabelKey(kind: string): string {
  switch (kind) {
    case 'submitted':
      return 'history.submitted';
    case 'review_started':
      return 'history.reviewStarted';
    case 'changes_requested':
      return 'history.changesRequested';
    case 'resubmitted':
      return 'history.resubmitted';
    case 'rejected':
      return 'history.rejected';
    case 'published':
    case 'initial_publication':
      return 'history.published';
    case 'internal_note':
      return 'history.internalNote';
    default:
      return 'history.unknown';
  }
}

export function dedupeEditorialHistory(
  events: ContentReviewHistoryEvent[],
): ContentReviewHistoryEvent[] {
  const seenPublication = new Set<string>();
  const seenNotes = new Set<string>();
  const result: ContentReviewHistoryEvent[] = [];
  for (const event of events) {
    if (event.kind === 'internal_note' || event.source === 'internal_note') {
      const key = `${event.created_at ?? ''}|${event.message}`;
      if (seenNotes.has(key)) continue;
      seenNotes.add(key);
    }
    if (
      event.kind === 'published' ||
      event.kind === 'initial_publication' ||
      event.source === 'publication_event'
    ) {
      const key = event.created_at ?? `published-${result.length}`;
      if (seenPublication.has(key)) continue;
      seenPublication.add(key);
    }
    result.push(event);
  }
  return result;
}

export function lifecycleErrorMessageKey(code: string | null | undefined): string {
  if (
    code &&
    (CONTENT_REVIEW_LIFECYCLE_ERROR_CODES as readonly string[]).includes(code)
  ) {
    return `lifecycle.errors.${code}`;
  }
  return 'lifecycle.errors.unknown';
}

export function shouldReconcileUncertainEditorialMutation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  if (error instanceof TypeError) return true;
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) return true;
  const status = (error as { status?: unknown }).status;
  return typeof status !== 'number';
}

export function editorialStatusFromDetail(
  detail: ContentReviewSessionDetail | null | undefined,
): string | null {
  return detail?.editorial_status ?? detail?.editorial?.editorial_status ?? null;
}

export function creatorFacingEditorialStatus(session: {
  editorial_status?: string | null;
  editorial?: { editorial_status?: string | null } | null;
  status?: string | null;
  is_available?: boolean | null;
}): string | null {
  return session.editorial_status ?? session.editorial?.editorial_status ?? null;
}

export function creatorCanEditSession(session: {
  status?: string | null;
  editorial?: { can_edit?: boolean } | null;
}): boolean {
  if (session.editorial?.can_edit === true) return true;
  return session.status === 'draft' && session.editorial == null;
}

export function creatorCanResubmitSession(session: {
  editorial?: { can_resubmit?: boolean } | null;
}): boolean {
  return session.editorial?.can_resubmit === true;
}

export function buildRequestChangesBody(message: string, expectedUpdatedAt: string) {
  return {
    message: message.trim(),
    expected_updated_at: expectedUpdatedAt,
  };
}

export function buildRejectBody(
  message: string,
  expectedUpdatedAt: string,
  confirmed: boolean,
): {
  message: string;
  expected_updated_at: string;
  rejection_confirmed: true;
} | null {
  if (confirmed !== true) return null;
  return {
    message: message.trim(),
    expected_updated_at: expectedUpdatedAt,
    rejection_confirmed: true,
  };
}

export function buildResubmitBody(expectedUpdatedAt: string, message?: string) {
  const body: { expected_updated_at: string; message?: string } = {
    expected_updated_at: expectedUpdatedAt,
  };
  const trimmed = message?.trim();
  if (trimmed) body.message = trimmed;
  return body;
}

export function isBlankFeedback(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

/** Trimmed staff display names only. Empty or whitespace-only values are unusable. */
export function usableEditorialDisplayName(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed || null;
}

export function editorialActorLabel(
  displayName: string | null | undefined,
  fallback: string,
): string {
  return usableEditorialDisplayName(displayName) ?? fallback;
}

export function lastReviewerAssigned(source: {
  last_reviewer_user_id?: number | null;
  last_reviewer_display_name?: string | null;
  editorial?: {
    last_reviewer_user_id?: number | null;
    last_reviewer_display_name?: string | null;
  } | null;
}): boolean {
  return (
    source.last_reviewer_user_id != null ||
    source.editorial?.last_reviewer_user_id != null ||
    usableEditorialDisplayName(source.last_reviewer_display_name) != null ||
    usableEditorialDisplayName(source.editorial?.last_reviewer_display_name) != null
  );
}

export function lastReviewerDisplayName(source: {
  last_reviewer_display_name?: string | null;
  editorial?: { last_reviewer_display_name?: string | null } | null;
}): string | null {
  return (
    usableEditorialDisplayName(source.last_reviewer_display_name) ??
    usableEditorialDisplayName(source.editorial?.last_reviewer_display_name)
  );
}

export function assignedLastReviewerLabel(
  source: {
    last_reviewer_user_id?: number | null;
    last_reviewer_display_name?: string | null;
    editorial?: {
      last_reviewer_user_id?: number | null;
      last_reviewer_display_name?: string | null;
    } | null;
  },
  fallback: string,
): string | null {
  if (!lastReviewerAssigned(source)) return null;
  return editorialActorLabel(lastReviewerDisplayName(source), fallback);
}

export function historyActorAssigned(event: {
  actor_user_id?: number | null;
  actor_display_name?: string | null;
}): boolean {
  return event.actor_user_id != null || usableEditorialDisplayName(event.actor_display_name) != null;
}

export function historyActorLabel(
  event: {
    actor_user_id?: number | null;
    actor_display_name?: string | null;
  },
  fallback: string,
): string | null {
  if (!historyActorAssigned(event)) return null;
  return editorialActorLabel(event.actor_display_name, fallback);
}

export function publicationReviewerLabel(
  approval: { reviewer_display_name?: string | null } | null | undefined,
  fallback: string,
): string | null {
  if (!approval) return null;
  return editorialActorLabel(approval.reviewer_display_name, fallback);
}
