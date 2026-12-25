import type {
  GuidedSessionOnBehalfAccess,
  GuidedSessionOnBehalfListScope,
  GuidedSessionOwnership,
  GuidedSessionOwnershipKind,
  PublicInstructorIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import {
  hasGuidedSessionOnBehalfAccess,
  onBehalfListFiltersAvailable,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';

export const ON_BEHALF_DRAFT_STORAGE_PREFIX = 'inigo.studio.guidedSessionOnBehalfDraft.';

export type OwnershipSelection = {
  kind: GuidedSessionOwnershipKind;
  instructor: PublicInstructorIdentity | null;
};

export function defaultOwnershipSelection(): OwnershipSelection {
  return { kind: 'self', instructor: null };
}

export function shouldShowOwnershipPicker(
  access: GuidedSessionOnBehalfAccess | null | undefined,
): boolean {
  return hasGuidedSessionOnBehalfAccess(access);
}

export function shouldShowOnBehalfLibraryFilters(
  access: GuidedSessionOnBehalfAccess | null | undefined,
): boolean {
  return onBehalfListFiltersAvailable(access);
}

export function libraryScopesForAccess(input: {
  canCreateForSelf: boolean;
}): GuidedSessionOnBehalfListScope[] {
  return input.canCreateForSelf
    ? ['mine', 'created_on_behalf', 'platform']
    : ['created_on_behalf', 'platform'];
}

export function defaultLibraryScopeForAccess(input: {
  canCreateForSelf: boolean;
}): GuidedSessionOnBehalfListScope {
  return input.canCreateForSelf ? 'mine' : 'created_on_behalf';
}

export function classifyOperatorLibrarySession(
  session: Pick<
    StudioGuidedSession,
    'created_on_behalf' | 'guide_id' | 'guide' | 'ownership'
  >,
): GuidedSessionOnBehalfListScope | null {
  const guideId = session.guide_id ?? session.guide?.id ?? null;
  if (session.created_on_behalf === true && guideId != null) return 'created_on_behalf';
  if (session.ownership?.kind === 'instructor') return 'created_on_behalf';
  if (
    session.created_on_behalf === false &&
    guideId == null &&
    (session.ownership?.kind === 'platform' || session.guide?.id == null)
  ) {
    return 'platform';
  }
  if (session.ownership?.kind === 'platform') return 'platform';
  return 'mine';
}

export function instructorNameForCreate(input: {
  selection: OwnershipSelection;
  selfInstructorName: string;
  platformDisplayName: string;
}): string {
  if (input.selection.kind === 'instructor') {
    return input.selection.instructor?.displayName.trim() || '';
  }
  if (input.selection.kind === 'platform') {
    return input.platformDisplayName.trim() || 'Inigo';
  }
  return input.selfInstructorName.trim();
}

export function ownershipSelectionError(
  selection: OwnershipSelection,
  onBehalfEnabled: boolean,
): 'instructorRequired' | null {
  if (!onBehalfEnabled) return null;
  if (selection.kind === 'instructor' && !selection.instructor) return 'instructorRequired';
  return null;
}

export function createShouldSendOnBehalfOwnership(
  access: GuidedSessionOnBehalfAccess | null | undefined,
  selection: OwnershipSelection,
): boolean {
  if (!hasGuidedSessionOnBehalfAccess(access)) return false;
  return selection.kind === 'instructor' || selection.kind === 'platform';
}

export function canCreateGuidedSessionForSelf(
  guidedSessionsCapability: boolean,
  onBehalfAccess?: Pick<GuidedSessionOnBehalfAccess, 'canCreate' | 'canCreateSelf'> | null,
): boolean {
  if (onBehalfAccess?.canCreate && onBehalfAccess.canCreateSelf != null) {
    return onBehalfAccess.canCreateSelf;
  }
  return guidedSessionsCapability === true;
}

export function defaultOwnershipSelectionForAccess(input: {
  canCreateForSelf: boolean;
}): OwnershipSelection {
  return input.canCreateForSelf
    ? defaultOwnershipSelection()
    : { kind: 'instructor', instructor: null };
}

export function sessionOwnership(
  session: Pick<StudioGuidedSession, 'ownership'> | null | undefined,
): GuidedSessionOwnership | null {
  return session?.ownership ?? null;
}

export function sessionOwnershipIsLocked(
  session: Pick<StudioGuidedSession, 'ownership'> | null | undefined,
): boolean {
  const ownership = sessionOwnership(session);
  if (!ownership) return false;
  if (ownership.kind === 'self') return ownership.locked;
  return true;
}

export function shouldShowOwnershipIndicator(
  session: Pick<StudioGuidedSession, 'ownership' | 'instructor'> | null | undefined,
): boolean {
  const ownership = sessionOwnership(session);
  return ownership?.kind === 'instructor' || ownership?.kind === 'platform';
}

export function ownershipDisplayName(
  session: Pick<StudioGuidedSession, 'ownership' | 'instructor'> | null | undefined,
  platformDisplayName = 'Inigo',
): string | null {
  const ownership = sessionOwnership(session);
  if (ownership?.kind === 'platform') return platformDisplayName;
  if (ownership?.kind === 'instructor') {
    return ownership.instructor?.displayName || session?.instructor?.trim() || null;
  }
  return session?.instructor?.trim() || null;
}

export function distinguishingLabelForResult(
  instructor: PublicInstructorIdentity,
  results: readonly PublicInstructorIdentity[],
): string | null {
  const duplicates = results.filter(
    (item) => item.displayName.toLowerCase() === instructor.displayName.toLowerCase(),
  );
  if (duplicates.length < 2) return null;
  return instructor.distinguishingLabel ?? instructor.slug;
}

export function onBehalfDraftStorageKey(userId: string): string {
  return `${ON_BEHALF_DRAFT_STORAGE_PREFIX}${userId}`;
}

export type PersistedCreateDraft = {
  selection: OwnershipSelection;
  form: Record<string, unknown>;
};

export function readPersistedCreateDraft(userId: string): PersistedCreateDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(onBehalfDraftStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedCreateDraft;
    if (!parsed || typeof parsed !== 'object' || !parsed.form) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writePersistedCreateDraft(userId: string, draft: PersistedCreateDraft): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(onBehalfDraftStorageKey(userId), JSON.stringify(draft));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearPersistedCreateDraft(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(onBehalfDraftStorageKey(userId));
  } catch {
    /* ignore */
  }
}
