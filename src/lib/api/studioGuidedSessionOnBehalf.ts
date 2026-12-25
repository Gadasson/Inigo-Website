import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';
import type { CreateGuidedSessionDraftPayload } from '@/lib/api/studioGuidedSessions';

/**
 * Confirmed Studio contract for administrative guided-session creation.
 * Production clients call these endpoints only when bootstrap advertises
 * `studio_access.guided_sessions.can_create_on_behalf === true`.
 */
export const GUIDED_SESSION_ON_BEHALF_ACCESS_KEY = 'guided_sessions' as const;
export const INSTRUCTOR_SEARCH_PATH = '/api/studio/guided-sessions/instructors/' as const;
export const ON_BEHALF_LIST_SCOPE_PARAM = 'scope' as const;

export type GuidedSessionOwnershipKind = 'self' | 'instructor' | 'platform';

export type GuidedSessionOnBehalfListScope = 'mine' | 'created_on_behalf' | 'platform';

export type InstructorOwnershipResolution = 'creator_owned' | 'platform_owned';

export type PublicInstructorIdentity = {
  guideId: number;
  displayName: string;
  displayNameEn: string;
  displayNameHe: string;
  photoUrl: string | null;
  slug: string | null;
  distinguishingLabel: string | null;
  /** Present on instructor search. Absent on older servers. */
  ownershipResolution?: InstructorOwnershipResolution | null;
};

export type GuidedSessionOwnership = {
  kind: GuidedSessionOwnershipKind;
  locked: boolean;
  instructor: PublicInstructorIdentity | null;
};

export type GuidedSessionOnBehalfAccess = {
  canCreate: boolean;
  /**
   * `true`/`false` when the server advertises `can_create_self`.
   * `null` when the field is absent (older servers).
   */
  canCreateSelf: boolean | null;
  /**
   * Unused bootstrap hint. Phase 8C eligibility is advertised on session detail
   * as `can_reassign_instructor`. Older backends omit both.
   */
  canReassignInstructor: boolean;
  instructorSearchPath: string | null;
  listScopeParam: string | null;
  listScopes: Partial<Record<GuidedSessionOnBehalfListScope, string>>;
  platformDisplayName: string;
};

export const EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS: GuidedSessionOnBehalfAccess = {
  canCreate: false,
  canCreateSelf: null,
  canReassignInstructor: false,
  instructorSearchPath: null,
  listScopeParam: null,
  listScopes: {},
  platformDisplayName: 'Inigo',
};

export const GUIDED_SESSION_REASSIGN_INSTRUCTOR_PATH =
  '/api/studio/guided-sessions/{id}/reassign-instructor/' as const;

export type StudioSessionGuideIdentity = {
  id: number | null;
  displayName: string | null;
  type: string | null;
  slug: string | null;
  photoUrl: string | null;
};

export type OnBehalfCreateFields =
  | { creation_mode: 'on_behalf'; instructor_guide_id: number }
  | { creation_mode: 'platform' };

const PRIVATE_INSTRUCTOR_FIELDS = [
  'email',
  'phone',
  'phone_number',
  'username',
  'firebase_uid',
  'uid',
  'token',
  'last_login',
  'is_staff',
  'is_superuser',
  'user_id',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  return null;
}

export function localizedInstructorName(
  instructor: Pick<PublicInstructorIdentity, 'displayNameEn' | 'displayNameHe' | 'displayName'>,
  locale: string,
): string {
  if (locale === 'he') {
    return instructor.displayNameHe || instructor.displayNameEn || instructor.displayName;
  }
  return instructor.displayNameEn || instructor.displayNameHe || instructor.displayName;
}

export function parsePublicInstructorIdentity(
  value: unknown,
  locale = 'en',
): PublicInstructorIdentity | null {
  if (!isRecord(value)) return null;
  const guideId = asPositiveInt(value.guide_id);
  const displayNameEn = asTrimmedString(value.display_name_en) ?? '';
  const displayNameHe = asTrimmedString(value.display_name_he) ?? '';
  if (guideId == null || (!displayNameEn && !displayNameHe)) return null;
  if (value.eligible_for_on_behalf === false) return null;

  const photoUrl = asTrimmedString(value.profile_image);
  const slug = asTrimmedString(value.slug);
  const ownershipResolution: InstructorOwnershipResolution | null =
    value.ownership_resolution === 'creator_owned' || value.ownership_resolution === 'platform_owned'
      ? value.ownership_resolution
      : null;
  const identity = {
    guideId,
    displayName: '',
    displayNameEn,
    displayNameHe,
    photoUrl,
    slug,
    distinguishingLabel: slug,
    ownershipResolution,
  };
  return {
    ...identity,
    displayName: localizedInstructorName(identity, locale),
  };
}

export function parseStudioSessionGuide(value: unknown): StudioSessionGuideIdentity | null {
  if (!isRecord(value)) return null;
  const id = value.id === null ? null : asPositiveInt(value.id);
  if (id == null && value.id !== null && value.id !== undefined) return null;
  return {
    id: id ?? null,
    displayName: asTrimmedString(value.display_name),
    type: asTrimmedString(value.type),
    slug: asTrimmedString(value.slug),
    photoUrl: asTrimmedString(value.profile_image),
  };
}

export function instructorIdentityFromSession(session: {
  guide_id?: number | null;
  instructor?: string | null;
  guide?: StudioSessionGuideIdentity | null;
  ownership_resolution?: string | null;
}): PublicInstructorIdentity | null {
  const guide = session.guide ?? null;
  const guideId = session.guide_id ?? guide?.id ?? null;
  if (guideId == null) return null;
  const displayName =
    asTrimmedString(guide?.displayName) ?? asTrimmedString(session.instructor) ?? '';
  const ownershipResolution: InstructorOwnershipResolution | null =
    session.ownership_resolution === 'creator_owned' ||
    session.ownership_resolution === 'platform_owned'
      ? session.ownership_resolution
      : null;
  return {
    guideId,
    displayName,
    displayNameEn: displayName,
    displayNameHe: displayName,
    photoUrl: guide?.photoUrl ?? null,
    slug: guide?.slug ?? null,
    distinguishingLabel: guide?.slug ?? null,
    ownershipResolution,
  };
}

export function instructorIsUnlinkedGuide(
  instructor: Pick<PublicInstructorIdentity, 'ownershipResolution'> | null | undefined,
): boolean {
  return instructor?.ownershipResolution === 'platform_owned';
}

export function parseGuidedSessionOwnership(value: unknown): GuidedSessionOwnership | null {
  if (!isRecord(value)) return null;
  const kind = value.kind;
  if (kind !== 'self' && kind !== 'instructor' && kind !== 'platform') return null;
  const instructor =
    kind === 'instructor' ? parsePublicInstructorIdentity(value.instructor) : null;
  if (kind === 'instructor' && !instructor) return null;
  return {
    kind,
    locked: value.locked === true,
    instructor,
  };
}

export function deriveGuidedSessionOwnership(session: {
  owner_user_id?: number | null;
  created_by_user_id?: number | null;
  guide_id?: number | null;
  ownership_resolution?: string | null;
  instructor?: string | null;
  created_on_behalf?: boolean | null;
  guide?: StudioSessionGuideIdentity | null;
}): GuidedSessionOwnership | null {
  const createdBy = session.created_by_user_id;
  const owner = session.owner_user_id;
  const guideId = session.guide_id ?? session.guide?.id ?? null;
  const platformOwned =
    session.ownership_resolution === 'platform_owned' || owner === null;
  const createdOnBehalf = session.created_on_behalf === true;

  if (createdOnBehalf && guideId != null) {
    return {
      kind: 'instructor',
      locked: true,
      instructor: instructorIdentityFromSession({ ...session, guide_id: guideId }),
    };
  }

  if (session.created_on_behalf === false && platformOwned && guideId == null) {
    return { kind: 'platform', locked: true, instructor: null };
  }

  if (platformOwned && guideId == null) {
    if (createdBy == null && owner !== null) return null;
    if (createdBy == null && owner == null && session.ownership_resolution !== 'platform_owned') {
      return null;
    }
    return { kind: 'platform', locked: true, instructor: null };
  }

  if (
    guideId != null &&
    ((createdBy != null && owner != null && createdBy !== owner) ||
      (platformOwned && createdBy != null))
  ) {
    return {
      kind: 'instructor',
      locked: true,
      instructor: instructorIdentityFromSession({ ...session, guide_id: guideId }),
    };
  }

  return null;
}

/**
 * Parse `studio_access.guided_sessions`.
 * A missing or non-true `can_create_on_behalf` grants nothing. Staff status is ignored.
 */
export function parseGuidedSessionOnBehalfAccess(
  value: unknown,
): GuidedSessionOnBehalfAccess {
  if (!isRecord(value) || value.can_create_on_behalf !== true) {
    return { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS };
  }

  return {
    canCreate: true,
    canCreateSelf:
      value.can_create_self === true ? true : value.can_create_self === false ? false : null,
    canReassignInstructor: value.can_reassign_instructor === true,
    instructorSearchPath: INSTRUCTOR_SEARCH_PATH,
    listScopeParam: ON_BEHALF_LIST_SCOPE_PARAM,
    listScopes: {
      mine: 'mine',
      created_on_behalf: 'created_on_behalf',
      platform: 'platform',
    },
    platformDisplayName: 'Inigo',
  };
}

export function hasGuidedSessionOnBehalfAccess(
  access: Pick<GuidedSessionOnBehalfAccess, 'canCreate'> | null | undefined,
): boolean {
  return access?.canCreate === true;
}

export function onBehalfListFiltersAvailable(
  access: GuidedSessionOnBehalfAccess | null | undefined,
): boolean {
  if (!hasGuidedSessionOnBehalfAccess(access) || !access?.listScopeParam) return false;
  return Boolean(
    access.listScopes.mine &&
      access.listScopes.created_on_behalf &&
      access.listScopes.platform,
  );
}

function normalizeInstructorList(data: unknown, locale: string): PublicInstructorIdentity[] {
  const raw = isRecord(data) && Array.isArray(data.instructors) ? data.instructors : [];
  const seen = new Set<number>();
  const instructors: PublicInstructorIdentity[] = [];
  for (const item of raw) {
    const parsed = parsePublicInstructorIdentity(item, locale);
    if (!parsed || seen.has(parsed.guideId)) continue;
    seen.add(parsed.guideId);
    instructors.push(parsed);
  }
  return instructors;
}

export function instructorSearchQueryPath(
  searchPath: string,
  input: { q: string },
): string {
  const params = new URLSearchParams();
  const query = input.q.trim();
  if (query) params.set('q', query);
  params.set('limit', '20');
  params.set('offset', '0');
  return `${searchPath}?${params.toString()}`;
}

export async function searchGuidedSessionInstructors(
  access: GuidedSessionOnBehalfAccess,
  input: { q: string; locale: string; token: string | null; signal?: AbortSignal },
): Promise<PublicInstructorIdentity[]> {
  if (!hasGuidedSessionOnBehalfAccess(access) || !access.instructorSearchPath) {
    throw new StudioApiError('Instructor search is not available.', 403, null);
  }
  if (!input.token) {
    throw new StudioApiError('Not authenticated', 401, null);
  }
  const payload = await studioFetch<unknown>(
    instructorSearchQueryPath(access.instructorSearchPath, input),
    { method: 'GET', token: input.token, signal: input.signal },
  );
  return normalizeInstructorList(payload, input.locale);
}

export function buildOnBehalfCreateFields(selection: {
  kind: GuidedSessionOwnershipKind;
  instructorGuideId: number | null;
}): OnBehalfCreateFields | null {
  if (selection.kind === 'platform') return { creation_mode: 'platform' };
  if (selection.kind !== 'instructor' || selection.instructorGuideId == null) return null;
  return {
    creation_mode: 'on_behalf',
    instructor_guide_id: selection.instructorGuideId,
  };
}

export async function createGuidedSessionDraftOnBehalf(
  payload: CreateGuidedSessionDraftPayload,
  fields: OnBehalfCreateFields,
  access: GuidedSessionOnBehalfAccess,
  token: string | null,
): Promise<unknown> {
  if (!hasGuidedSessionOnBehalfAccess(access)) {
    throw new StudioApiError('Creating a session for someone else is not available.', 403, null);
  }
  if (!token) {
    throw new StudioApiError('Not authenticated', 401, null);
  }
  if (fields.creation_mode === 'on_behalf' && !asPositiveInt(fields.instructor_guide_id)) {
    throw new StudioApiError('Select an existing instructor.', 400, null);
  }

  return studioFetch<unknown>('/api/studio/guided-sessions/', {
    method: 'POST',
    body: {
      ...payload,
      ...fields,
    },
    token,
  });
}

export async function listGuidedSessionsForOperator(
  access: GuidedSessionOnBehalfAccess,
  token: string | null,
  scope: GuidedSessionOnBehalfListScope,
): Promise<unknown> {
  if (!token) {
    throw new StudioApiError('Not authenticated', 401, null);
  }
  const advertisedScope = access.listScopes[scope];
  const path =
    onBehalfListFiltersAvailable(access) && advertisedScope && access.listScopeParam
      ? `/api/studio/guided-sessions/?${access.listScopeParam}=${encodeURIComponent(advertisedScope)}`
      : '/api/studio/guided-sessions/';
  return studioFetch<unknown>(path, { method: 'GET', token });
}

export type ReassignInstructorPayload =
  | { creation_mode: 'self'; expected_updated_at: string }
  | { creation_mode: 'platform'; expected_updated_at: string }
  | {
      creation_mode: 'on_behalf';
      instructor_guide_id: number;
      expected_updated_at: string;
    };

export function guidedSessionReassignInstructorPath(sessionId: number): string {
  return GUIDED_SESSION_REASSIGN_INSTRUCTOR_PATH.replace('{id}', String(sessionId));
}

export async function reassignGuidedSessionInstructor(
  sessionId: number,
  payload: ReassignInstructorPayload,
  access: GuidedSessionOnBehalfAccess,
  token: string | null,
): Promise<unknown> {
  if (!hasGuidedSessionOnBehalfAccess(access)) {
    throw new StudioApiError('Instructor reassignment is not available.', 403, null);
  }
  if (!token) {
    throw new StudioApiError('Not authenticated', 401, null);
  }
  if (payload.creation_mode === 'on_behalf' && !asPositiveInt(payload.instructor_guide_id)) {
    throw new StudioApiError('Select an existing instructor.', 400, null);
  }
  const expectedUpdatedAt =
    typeof payload.expected_updated_at === 'string' && payload.expected_updated_at.length > 0
      ? payload.expected_updated_at
      : null;
  if (!expectedUpdatedAt) {
    throw new StudioApiError('expected_updated_at is required.', 400, null);
  }

  const body: Record<string, unknown> = {
    creation_mode: payload.creation_mode,
    expected_updated_at: expectedUpdatedAt,
  };
  if (payload.creation_mode === 'on_behalf') {
    body.instructor_guide_id = payload.instructor_guide_id;
  }

  return studioFetch<unknown>(guidedSessionReassignInstructorPath(sessionId), {
    method: 'POST',
    body,
    token,
  });
}

export function stripPrivateInstructorFields<T extends Record<string, unknown>>(value: T): T {
  const next = { ...value };
  for (const field of PRIVATE_INSTRUCTOR_FIELDS) {
    delete next[field];
  }
  return next;
}
