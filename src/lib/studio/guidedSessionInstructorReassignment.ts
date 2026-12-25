import type {
  GuidedSessionOnBehalfAccess,
  GuidedSessionOwnershipKind,
  ReassignInstructorPayload,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import {
  canCreateGuidedSessionForSelf,
  type OwnershipSelection,
} from '@/lib/studio/guidedSessionOnBehalf';
import { shouldPollMediaReplacement } from '@/lib/studio/mediaReplacement';

export const GUIDED_SESSION_LIBRARY_CHANGED_EVENT = 'studio-guided-session-library-changed';

export type ReassignmentBlockReason =
  | 'saveFailed'
  | 'mediaBusy'
  | 'saving'
  | 'unchanged'
  | 'instructorRequired'
  | 'unsupported'
  | 'missingRevision';

const PROCESSING_STATUSES = new Set(['pending', 'processing', 'optimizing']);

export function sessionAllowsInstructorReassignment(
  access: GuidedSessionOnBehalfAccess | null | undefined,
  session: Pick<StudioGuidedSession, 'can_reassign_instructor'> | null | undefined,
): boolean {
  return access?.canCreate === true && session?.can_reassign_instructor === true;
}

export function sessionShowsInstructorReassignmentSection(
  access: GuidedSessionOnBehalfAccess | null | undefined,
  session:
    | Pick<StudioGuidedSession, 'can_reassign_instructor' | 'reassignment_block_reason'>
    | null
    | undefined,
): boolean {
  if (access?.canCreate !== true || !session) return false;
  if (session.can_reassign_instructor === true) return true;
  return session.reassignment_block_reason === 'media_processing';
}

/** Keep the server `updated_at` string exactly, including fractional seconds. */
export function serverSessionUpdatedAt(
  session: Pick<StudioGuidedSession, 'updated_at'> | null | undefined,
): string | null {
  return typeof session?.updated_at === 'string' && session.updated_at.length > 0
    ? session.updated_at
    : null;
}

export function reassignmentOptionsForAccess(input: {
  canCreateForSelf: boolean;
}): GuidedSessionOwnershipKind[] {
  return input.canCreateForSelf ? ['self', 'instructor', 'platform'] : ['instructor', 'platform'];
}

export function currentReassignmentSelection(
  session: Pick<
    StudioGuidedSession,
    'ownership' | 'created_on_behalf' | 'guide_id' | 'guide' | 'instructor'
  >,
): OwnershipSelection {
  if (session.ownership?.kind === 'platform') {
    return { kind: 'platform', instructor: null };
  }
  if (session.ownership?.kind === 'instructor' && session.ownership.instructor) {
    return { kind: 'instructor', instructor: session.ownership.instructor };
  }
  if (session.created_on_behalf === true && (session.guide_id != null || session.guide?.id != null)) {
    const guideId = session.guide_id ?? session.guide?.id ?? 0;
    const displayName = session.guide?.displayName || session.instructor || '';
    return {
      kind: 'instructor',
      instructor: {
        guideId,
        displayName,
        displayNameEn: displayName,
        displayNameHe: displayName,
        photoUrl: session.guide?.photoUrl ?? null,
        slug: session.guide?.slug ?? null,
        distinguishingLabel: session.guide?.slug ?? null,
        ownershipResolution: null,
      },
    };
  }
  if (session.ownership?.kind === 'self' || session.created_on_behalf !== true) {
    return { kind: 'self', instructor: null };
  }
  return { kind: 'self', instructor: null };
}

export function instructorDisplayForSession(
  session: Pick<StudioGuidedSession, 'ownership' | 'instructor' | 'guide'>,
  platformDisplayName = 'Inigo',
): { name: string; photoUrl: string | null } {
  if (session.ownership?.kind === 'platform') {
    return {
      name: session.instructor?.trim() || session.guide?.displayName?.trim() || platformDisplayName,
      photoUrl: session.guide?.photoUrl ?? null,
    };
  }
  if (session.ownership?.kind === 'instructor') {
    return {
      name:
        session.ownership.instructor?.displayName ||
        session.guide?.displayName ||
        session.instructor?.trim() ||
        '',
      photoUrl: session.ownership.instructor?.photoUrl ?? session.guide?.photoUrl ?? null,
    };
  }
  return {
    name: session.guide?.displayName || session.instructor?.trim() || '',
    photoUrl: session.guide?.photoUrl ?? null,
  };
}

export function selectionsMatch(current: OwnershipSelection, proposed: OwnershipSelection): boolean {
  if (current.kind !== proposed.kind) return false;
  if (current.kind !== 'instructor') return true;
  return current.instructor?.guideId === proposed.instructor?.guideId;
}

export function proposedInstructorName(
  selection: OwnershipSelection,
  selfName: string,
  platformDisplayName: string,
): string {
  if (selection.kind === 'instructor') return selection.instructor?.displayName.trim() || '';
  if (selection.kind === 'platform') return platformDisplayName;
  return selfName.trim();
}

export function proposedPublicInstructorCredit(
  selection: OwnershipSelection,
  currentCredit: string,
  selfName: string,
): string {
  if (selection.kind === 'instructor') return selection.instructor?.displayName.trim() || '';
  if (selection.kind === 'platform') return currentCredit.trim();
  return selfName.trim();
}

export function instructorCreditIsLocked(
  session: Pick<StudioGuidedSession, 'ownership'> | null | undefined,
): boolean {
  return session?.ownership?.kind === 'instructor';
}

export function buildReassignmentPayload(
  selection: OwnershipSelection,
  expectedUpdatedAt?: string | null,
): ReassignInstructorPayload | null {
  const token = typeof expectedUpdatedAt === 'string' && expectedUpdatedAt.length > 0
    ? expectedUpdatedAt
    : null;
  if (!token) return null;
  if (selection.kind === 'self') {
    return { creation_mode: 'self', expected_updated_at: token };
  }
  if (selection.kind === 'platform') {
    return { creation_mode: 'platform', expected_updated_at: token };
  }
  if (!selection.instructor?.guideId) return null;
  return {
    creation_mode: 'on_behalf',
    instructor_guide_id: selection.instructor.guideId,
    expected_updated_at: token,
  };
}

export function reassignmentConfirmationKind(
  selection: OwnershipSelection,
): 'self' | 'linked' | 'unlinked' | 'platform' {
  if (selection.kind === 'self') return 'self';
  if (selection.kind === 'platform') return 'platform';
  return selection.instructor?.ownershipResolution === 'platform_owned' ? 'unlinked' : 'linked';
}

export function sessionMediaIsProcessing(
  session: Pick<
    StudioGuidedSession,
    | 'thumbnail_optimization_status'
    | 'video_optimization_status'
    | 'video_optimization_display_status'
    | 'media_replacement'
    | 'reassignment_block_reason'
  > | null | undefined,
): boolean {
  if (!session) return false;
  if (session.reassignment_block_reason === 'media_processing') return true;
  if (PROCESSING_STATUSES.has(session.thumbnail_optimization_status ?? '')) return true;
  if (PROCESSING_STATUSES.has(session.video_optimization_status ?? '')) return true;
  if (session.video_optimization_display_status === 'optimizing') return true;
  return shouldPollMediaReplacement(session.media_replacement);
}

export function reassignmentBlockReason(input: {
  supported: boolean;
  saveFailed: boolean;
  mediaBusy: boolean;
  saving: boolean;
  current: OwnershipSelection;
  proposed: OwnershipSelection;
  expectedUpdatedAt?: string | null;
}): ReassignmentBlockReason | null {
  if (!input.supported) return 'unsupported';
  if (input.saveFailed) return 'saveFailed';
  if (input.mediaBusy) return 'mediaBusy';
  if (input.saving) return 'saving';
  if (input.proposed.kind === 'instructor' && !input.proposed.instructor) return 'instructorRequired';
  if (selectionsMatch(input.current, input.proposed)) return 'unchanged';
  if (!input.expectedUpdatedAt?.trim()) return 'missingRevision';
  return null;
}

export function applyAuthoritativeReassignmentForm<T extends { instructor: string }>(
  form: T,
  session: Pick<StudioGuidedSession, 'instructor'>,
): T {
  return {
    ...form,
    instructor: typeof session.instructor === 'string' ? session.instructor : form.instructor,
  };
}

export function applyAuthoritativeReassignmentSession(
  updated: StudioGuidedSession,
): StudioGuidedSession {
  return updated;
}

export function reassignmentErrorMessageKey(
  code: string | null,
  status?: number | null,
):
  | 'permissionLost'
  | 'staleRevision'
  | 'mediaProcessing'
  | 'notEligible'
  | 'invalidInstructor'
  | 'missingCapability'
  | null {
  if (status === 403 || status === 404) return 'permissionLost';
  if (code === 'stale_session_revision') return 'staleRevision';
  if (code === 'media_processing') return 'mediaProcessing';
  if (code === 'reassignment_not_eligible') return 'notEligible';
  if (
    code === 'invalid_instructor' ||
    code === 'inactive_guide' ||
    code === 'inactive_account' ||
    code === 'ambiguous_identity'
  ) {
    return 'invalidInstructor';
  }
  if (code === 'missing_guided_session_capability') return 'missingCapability';
  return null;
}

export function allowedReassignmentSelection(
  selection: OwnershipSelection,
  access: GuidedSessionOnBehalfAccess,
  guidedSessionsCapability: boolean,
): OwnershipSelection {
  const canSelf = canCreateGuidedSessionForSelf(guidedSessionsCapability, access);
  if (selection.kind === 'self' && !canSelf) {
    return { kind: 'instructor', instructor: null };
  }
  return selection;
}

export function notifyGuidedSessionLibraryChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(GUIDED_SESSION_LIBRARY_CHANGED_EVENT));
}

export function getStudioReassignmentBlockReason(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const body = 'body' in error ? (error as { body?: unknown }).body : null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const reason = (body as { reassignment_block_reason?: unknown }).reassignment_block_reason;
  return typeof reason === 'string' && reason.trim() ? reason.trim() : null;
}
