import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import {
  creatorCanEditSession,
  creatorCanResubmitSession,
  creatorFacingEditorialStatus,
  editorialStatusLabelKey,
} from '@/lib/studio/contentReviewLifecycle';

export function creatorSessionEditorialStatus(session: StudioGuidedSession | null | undefined): string | null {
  if (!session) return null;
  return creatorFacingEditorialStatus(session);
}

export function creatorSessionStatusLabelKey(session: StudioGuidedSession): string {
  const editorial = creatorSessionEditorialStatus(session);
  if (editorial) return editorialStatusLabelKey(editorial);
  return '';
}

export function creatorNeedsReturnedEdits(session: StudioGuidedSession | null | undefined): boolean {
  return creatorSessionEditorialStatus(session) === 'changes_requested' && creatorCanEditSession(session ?? {});
}

export function creatorSessionIsRejected(session: StudioGuidedSession | null | undefined): boolean {
  return creatorSessionEditorialStatus(session) === 'rejected';
}

export function creatorSessionIsReadOnlyReview(session: StudioGuidedSession | null | undefined): boolean {
  const status = creatorSessionEditorialStatus(session);
  return status === 'pending_review' || status === 'in_review' || status === 'resubmitted';
}

export function creatorReturnedPatchToken(session: StudioGuidedSession | null | undefined): string | undefined {
  if (!session || session.status === 'draft') return undefined;
  if (!creatorCanEditSession(session)) return undefined;
  return session.updated_at;
}

export function creatorCanOpenResubmit(session: StudioGuidedSession | null | undefined): boolean {
  return creatorCanResubmitSession(session ?? {});
}
