import { studioFetch } from '@/lib/api/studioApiClient';
import {
  overlayEditorialPermittedActions,
  parseContentReviewPermissions,
  parseContentReviewReadiness,
  parseContentReviewSafety,
  type ContentReviewEditorialSummary,
  type ContentReviewPermissions,
  type ContentReviewReadinessReport,
  type ContentReviewSafety,
  type ContentReviewSafetyAssignment,
  type ContentReviewStatus,
} from '@/lib/api/studioContentReview';

const BASE = '/api/studio/content-review';

export type SafetyDisplayPolicy = 'available' | 'once_per_version' | 'every_start' | string;

export type SafetyDisplayPolicyOption = {
  value: string;
  description: string;
};

export type SafetyBilingualFields = {
  title_en: string;
  title_he: string;
  before_en: string;
  before_he: string;
  stop_en: string;
  stop_he: string;
  after_stop_en: string;
  after_stop_he: string;
  urgent_help_en: string;
  urgent_help_he: string;
};

export type SafetyVersionSummary = {
  id: number;
  profile_id: number;
  version: number;
  status: string;
  display_policy: SafetyDisplayPolicy;
  requires_acknowledgement: boolean;
  approved_at: string | null;
  approved_by_id: number | null;
  created_at: string | null;
  updated_at: string | null;
  title_en: string | null;
  title_he: string | null;
};

export type SafetyVersionDetail = SafetyVersionSummary &
  SafetyBilingualFields & {
    approval_ready?: boolean;
    missing_bilingual_fields?: string[];
  };

export type SafetyProfileUsage = {
  guided_active_assignments: number;
  unguided_active_assignments: number;
  total_active_assignments: number;
};

export type SafetyProfileSummary = {
  id: number;
  code: string;
  created_at: string | null;
  updated_at: string | null;
  has_approved_version: boolean;
  has_open_draft: boolean;
  current_approved_version: SafetyVersionSummary | null;
  open_draft_version: SafetyVersionSummary | null;
  usage: SafetyProfileUsage;
  catalog_revision: number | null;
};

export type SafetyProfileDetail = SafetyProfileSummary & {
  permissions: ContentReviewPermissions;
  current_approved_content: SafetyVersionDetail | null;
  open_draft_content: SafetyVersionDetail | null;
  versions: SafetyVersionSummary[];
  display_policies: SafetyDisplayPolicyOption[];
};

export type SafetyLifecycleFilter =
  | 'has_approved'
  | 'has_draft'
  | 'approved_only'
  | 'draft_only'
  | 'retired_only'
  | string;

export type SafetyProfileListParams = {
  q?: string;
  lifecycle?: SafetyLifecycleFilter;
  page?: number;
  page_size?: number;
};

export type SafetyProfileListResponse = {
  permissions: ContentReviewPermissions;
  filters: { q: string | null; lifecycle: string | null };
  results: SafetyProfileSummary[];
  pagination: {
    page: number;
    page_size: number;
    has_next: boolean;
    has_previous?: boolean;
    total_count: number;
    total_pages?: number;
  };
  catalog_revision: number | null;
};

export type SessionSafetyResponse = {
  id: number;
  session_id: string;
  review_status: ContentReviewStatus;
  permissions: ContentReviewPermissions;
  permitted_actions: ContentReviewEditorialSummary['permitted_actions'] | null;
  safety_review_state: string | null;
  safety_reviewed_at: string | null;
  safety_reviewed_by_id: number | null;
  assignments: ContentReviewSafetyAssignment[];
  /** Safety catalog revision — not the session concurrency token. */
  catalog_revision: number | null;
  /**
   * Session template timestamp used as `expected_updated_at` for metadata /
   * practice-flow mutations. Distinct from draft-version concurrency and
   * from `catalog_revision`.
   */
  updated_at: string | null;
  concurrency: { expected_updated_at: string; token_field: string };
  readiness: ContentReviewReadinessReport;
};

export type SafetyDraftWritableFields = Partial<SafetyBilingualFields> & {
  code?: string;
  display_policy?: SafetyDisplayPolicy;
  requires_acknowledgement?: boolean;
  expected_updated_at?: string;
};

export type SafetyImpactConfirmationToken = {
  expected_catalog_revision: number;
  expected_version_updated_at: string;
  version_id: number;
  profile_id: number;
};

export type SafetyImpactGuidedUsage = {
  template_id: number;
  session_id: string;
  title: string;
  review_status: string | null;
  is_available: boolean | null;
  sort_order: number;
};

export type SafetyImpactUnguidedUsage = {
  practice_type: string;
  safety_review_state: string | null;
  sort_order: number;
};

export type SafetyImpactResponse = {
  permissions: ContentReviewPermissions;
  profile_id: number;
  profile_code: string | null;
  draft_version: SafetyVersionDetail | null;
  previous_approved_version: SafetyVersionDetail | null;
  usage: SafetyProfileUsage;
  usage_preview: {
    guided: SafetyImpactGuidedUsage[];
    unguided: SafetyImpactUnguidedUsage[];
  };
  approval_ready: boolean;
  missing_bilingual_fields: string[];
  catalog_revision: number | null;
  confirmation_token: SafetyImpactConfirmationToken | null;
  notes: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

async function withToken<T>(
  token: string | null | undefined,
  run: (token: string) => Promise<T>,
): Promise<T> {
  if (!token) {
    const { StudioApiError } = await import('@/lib/api/studioApiClient');
    throw new StudioApiError('Authentication required.', 401, {
      error: 'Authentication required.',
      code: 'permission_denied',
    });
  }
  return run(token);
}

function emptyBilingual(): SafetyBilingualFields {
  return {
    title_en: '',
    title_he: '',
    before_en: '',
    before_he: '',
    stop_en: '',
    stop_he: '',
    after_stop_en: '',
    after_stop_he: '',
    urgent_help_en: '',
    urgent_help_he: '',
  };
}

function parseBilingual(source: Record<string, unknown>): SafetyBilingualFields {
  const empty = emptyBilingual();
  return {
    title_en: asString(source.title_en) ?? empty.title_en,
    title_he: asString(source.title_he) ?? empty.title_he,
    before_en: asString(source.before_en) ?? empty.before_en,
    before_he: asString(source.before_he) ?? empty.before_he,
    stop_en: asString(source.stop_en) ?? empty.stop_en,
    stop_he: asString(source.stop_he) ?? empty.stop_he,
    after_stop_en: asString(source.after_stop_en) ?? empty.after_stop_en,
    after_stop_he: asString(source.after_stop_he) ?? empty.after_stop_he,
    urgent_help_en: asString(source.urgent_help_en) ?? empty.urgent_help_en,
    urgent_help_he: asString(source.urgent_help_he) ?? empty.urgent_help_he,
  };
}

function parseVersionSummary(value: unknown): SafetyVersionSummary | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  return {
    id: value.id,
    profile_id: asNumber(value.profile_id) ?? 0,
    version: asNumber(value.version) ?? 0,
    status: asString(value.status) ?? '',
    display_policy: asString(value.display_policy) ?? 'once_per_version',
    requires_acknowledgement: value.requires_acknowledgement === true,
    approved_at: asString(value.approved_at),
    approved_by_id: asNumber(value.approved_by_id),
    created_at: asString(value.created_at),
    updated_at: asString(value.updated_at),
    title_en: asString(value.title_en),
    title_he: asString(value.title_he),
  };
}

/**
 * Full guidance payloads (`include_content=True`) always emit body keys.
 * List/summary version rows omit them — never treat those as editable content.
 */
function hasFullGuidanceContent(value: Record<string, unknown>): boolean {
  return (
    'before_en' in value ||
    'before_he' in value ||
    'stop_en' in value ||
    'stop_he' in value ||
    'after_stop_en' in value ||
    'after_stop_he' in value ||
    'urgent_help_en' in value ||
    'urgent_help_he' in value
  );
}

function parseVersionDetail(value: unknown): SafetyVersionDetail | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  if (!hasFullGuidanceContent(value)) return null;
  const summary = parseVersionSummary(value);
  if (!summary) return null;
  return {
    ...summary,
    ...parseBilingual(value),
    approval_ready: typeof value.approval_ready === 'boolean' ? value.approval_ready : undefined,
    missing_bilingual_fields: asStringArray(value.missing_bilingual_fields),
  };
}

function parseUsage(value: unknown): SafetyProfileUsage {
  const source = isRecord(value) ? value : {};
  return {
    guided_active_assignments: asNumber(source.guided_active_assignments) ?? 0,
    unguided_active_assignments: asNumber(source.unguided_active_assignments) ?? 0,
    total_active_assignments: asNumber(source.total_active_assignments) ?? 0,
  };
}

function parseProfileSummary(value: unknown): SafetyProfileSummary | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  return {
    id: value.id,
    code: asString(value.code) ?? '',
    created_at: asString(value.created_at),
    updated_at: asString(value.updated_at),
    has_approved_version: value.has_approved_version === true,
    has_open_draft: value.has_open_draft === true,
    current_approved_version: parseVersionSummary(value.current_approved_version),
    open_draft_version: parseVersionSummary(value.open_draft_version),
    usage: parseUsage(value.usage),
    catalog_revision: asNumber(value.catalog_revision),
  };
}

function parseDisplayPolicies(value: unknown): SafetyDisplayPolicyOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!isRecord(item) || typeof item.value !== 'string') return null;
      return {
        value: item.value,
        description: asString(item.description) ?? '',
      };
    })
    .filter((item): item is SafetyDisplayPolicyOption => item != null);
}

export function parseSafetyProfileDetail(value: unknown): SafetyProfileDetail | null {
  const summary = parseProfileSummary(value);
  if (!summary || !isRecord(value)) return null;
  // Backend detail uses `version_history`; keep `versions` as a compatibility alias.
  const versionsRaw = Array.isArray(value.version_history)
    ? value.version_history
    : Array.isArray(value.versions)
      ? value.versions
      : [];
  return {
    ...summary,
    permissions: parseContentReviewPermissions(value.permissions),
    // Only full `*_content` blobs are editable. Never promote title-only
    // `*_version` summaries into empty bilingual guidance that could overwrite saves.
    current_approved_content: parseVersionDetail(value.current_approved_content),
    open_draft_content: parseVersionDetail(value.open_draft_content),
    versions: versionsRaw
      .map(parseVersionSummary)
      .filter((item): item is SafetyVersionSummary => item != null),
    display_policies: parseDisplayPolicies(value.display_policies),
  };
}

function parseSessionConcurrency(value: unknown): {
  expected_updated_at: string;
  token_field: string;
} {
  const source = isRecord(value) ? value : {};
  return {
    expected_updated_at: asString(source.expected_updated_at) ?? '',
    token_field: asString(source.token_field) ?? 'expected_updated_at',
  };
}

export function parseSessionSafetyResponse(payload: Record<string, unknown>): SessionSafetyResponse {
  const nestedSafety = isRecord(payload.safety) ? payload.safety : null;
  const safetySource =
    Array.isArray(payload.assignments) || payload.safety_review_state != null
      ? payload
      : nestedSafety ?? payload;
  const safety: ContentReviewSafety = parseContentReviewSafety(safetySource);
  const readinessSource = isRecord(payload.readiness) ? payload.readiness : payload;
  const concurrency = parseSessionConcurrency(payload.concurrency);
  const updatedAt =
    asString(payload.updated_at) ??
    (concurrency.expected_updated_at ? concurrency.expected_updated_at : null);
  if (!concurrency.expected_updated_at && updatedAt) {
    concurrency.expected_updated_at = updatedAt;
  }
  return {
    id: asNumber(payload.id) ?? 0,
    session_id: asString(payload.session_id) ?? '',
    review_status: asString(payload.review_status) ?? 'pending_review',
    permissions: parseContentReviewPermissions(payload.permissions),
    permitted_actions:
      overlayEditorialPermittedActions(null, payload.permitted_actions)?.permitted_actions ?? null,
    safety_review_state: safety.safety_review_state,
    safety_reviewed_at: safety.safety_reviewed_at,
    safety_reviewed_by_id: safety.safety_reviewed_by_id,
    assignments: safety.assignments,
    catalog_revision: asNumber(payload.catalog_revision) ?? safety.catalog_revision ?? null,
    updated_at: updatedAt,
    concurrency,
    readiness: parseContentReviewReadiness(readinessSource),
  };
}

function parseSessionSafety(payload: Record<string, unknown>): SessionSafetyResponse {
  return parseSessionSafetyResponse(payload);
}

function buildListQuery(params: SafetyProfileListParams): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.lifecycle) search.set('lifecycle', params.lifecycle);
  if (params.page != null) search.set('page', String(params.page));
  if (params.page_size != null) search.set('page_size', String(params.page_size));
  const query = search.toString();
  return query ? `?${query}` : '';
}

export async function fetchSessionSafety(
  sessionId: number | string,
  token: string | null | undefined,
): Promise<SessionSafetyResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/safety/`,
      { token: authToken },
    );
    return parseSessionSafety(payload);
  });
}

export async function putSessionSafetyAssignments(
  sessionId: number | string,
  body: { profile_ids: number[]; expected_catalog_revision?: number | null },
  token: string | null | undefined,
): Promise<SessionSafetyResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/safety/`,
      {
        method: 'PUT',
        token: authToken,
        body: {
          profile_ids: body.profile_ids,
          ...(body.expected_catalog_revision != null
            ? { expected_catalog_revision: body.expected_catalog_revision }
            : {}),
        },
      },
    );
    return parseSessionSafety(payload);
  });
}

export async function confirmSessionSafety(
  sessionId: number | string,
  body: {
    profile_ids?: number[];
    expected_catalog_revision?: number | null;
  },
  token: string | null | undefined,
): Promise<SessionSafetyResponse> {
  return withToken(token, async (authToken) => {
    const requestBody: Record<string, unknown> = {};
    if (body.profile_ids) requestBody.profile_ids = body.profile_ids;
    if (body.expected_catalog_revision != null) {
      requestBody.expected_catalog_revision = body.expected_catalog_revision;
    }
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/safety/confirm/`,
      { method: 'POST', token: authToken, body: requestBody },
    );
    return parseSessionSafety(payload);
  });
}

export async function approveAndAttachSafetyVersion(
  sessionId: number | string,
  body: {
    version_id: number;
    expected_catalog_revision: number;
    expected_updated_at: string;
  },
  token: string | null | undefined,
): Promise<SessionSafetyResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/safety/approve-and-attach/`,
      { method: 'POST', token: authToken, body },
    );
    return parseSessionSafety(payload);
  });
}

export async function fetchSafetyProfiles(
  params: SafetyProfileListParams,
  token: string | null | undefined,
): Promise<SafetyProfileListResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-profiles/${buildListQuery(params)}`,
      { token: authToken },
    );
    const resultsRaw = Array.isArray(payload.results) ? payload.results : [];
    const pagination = isRecord(payload.pagination) ? payload.pagination : {};
    const filters = isRecord(payload.filters) ? payload.filters : {};
    return {
      permissions: parseContentReviewPermissions(payload.permissions),
      filters: {
        q: asString(filters.q),
        lifecycle: asString(filters.lifecycle),
      },
      results: resultsRaw
        .map(parseProfileSummary)
        .filter((item): item is SafetyProfileSummary => item != null),
      pagination: {
        page: asNumber(pagination.page) ?? 1,
        page_size: asNumber(pagination.page_size) ?? 20,
        has_next: pagination.has_next === true,
        has_previous: pagination.has_previous === true,
        total_count: asNumber(pagination.total_count) ?? 0,
        total_pages: asNumber(pagination.total_pages) ?? undefined,
      },
      catalog_revision: asNumber(payload.catalog_revision),
    };
  });
}

export async function createSafetyProfile(
  body: SafetyDraftWritableFields,
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(`${BASE}/safety-profiles/`, {
      method: 'POST',
      token: authToken,
      body,
    });
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}

export async function fetchSafetyProfile(
  profileId: number | string,
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-profiles/${profileId}/`,
      { token: authToken },
    );
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}

export async function cloneSafetyProfile(
  profileId: number | string,
  body: SafetyDraftWritableFields,
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-profiles/${profileId}/clone/`,
      { method: 'POST', token: authToken, body },
    );
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}

export async function createSafetyProfileDraft(
  profileId: number | string,
  body: SafetyDraftWritableFields,
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-profiles/${profileId}/drafts/`,
      { method: 'POST', token: authToken, body },
    );
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}

export async function patchSafetyVersion(
  versionId: number | string,
  body: SafetyDraftWritableFields & { expected_updated_at: string },
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-versions/${versionId}/`,
      { method: 'PATCH', token: authToken, body },
    );
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}

export async function fetchSafetyVersionImpact(
  versionId: number | string,
  token: string | null | undefined,
): Promise<SafetyImpactResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-versions/${versionId}/impact/`,
      { token: authToken },
    );
    const tokenRaw = isRecord(payload.confirmation_token) ? payload.confirmation_token : null;
    const preview = isRecord(payload.usage_preview) ? payload.usage_preview : {};
    const guidedRaw = Array.isArray(preview.guided) ? preview.guided : [];
    const unguidedRaw = Array.isArray(preview.unguided) ? preview.unguided : [];
    return {
      permissions: parseContentReviewPermissions(payload.permissions),
      profile_id: asNumber(payload.profile_id) ?? 0,
      profile_code: asString(payload.profile_code),
      draft_version: parseVersionDetail(payload.draft_version),
      previous_approved_version: parseVersionDetail(payload.previous_approved_version),
      usage: parseUsage(payload.usage),
      usage_preview: {
        guided: guidedRaw
          .map((item) => {
            if (!isRecord(item)) return null;
            return {
              template_id: asNumber(item.template_id) ?? 0,
              session_id: asString(item.session_id) ?? '',
              title: asString(item.title) ?? '',
              review_status: asString(item.review_status),
              is_available:
                typeof item.is_available === 'boolean' ? item.is_available : null,
              sort_order: asNumber(item.sort_order) ?? 0,
            };
          })
          .filter((item): item is SafetyImpactGuidedUsage => item != null),
        unguided: unguidedRaw
          .map((item) => {
            if (!isRecord(item)) return null;
            return {
              practice_type: asString(item.practice_type) ?? '',
              safety_review_state: asString(item.safety_review_state),
              sort_order: asNumber(item.sort_order) ?? 0,
            };
          })
          .filter((item): item is SafetyImpactUnguidedUsage => item != null),
      },
      approval_ready: payload.approval_ready === true,
      missing_bilingual_fields: asStringArray(payload.missing_bilingual_fields),
      catalog_revision: asNumber(payload.catalog_revision),
      confirmation_token: tokenRaw
        ? {
            expected_catalog_revision: asNumber(tokenRaw.expected_catalog_revision) ?? 0,
            expected_version_updated_at: asString(tokenRaw.expected_version_updated_at) ?? '',
            version_id: asNumber(tokenRaw.version_id) ?? 0,
            profile_id: asNumber(tokenRaw.profile_id) ?? 0,
          }
        : null,
      notes: asStringArray(payload.notes),
    };
  });
}

export async function approveSafetyVersion(
  versionId: number | string,
  body: { expected_catalog_revision: number; expected_updated_at: string },
  token: string | null | undefined,
): Promise<SafetyProfileDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/safety-versions/${versionId}/approve/`,
      { method: 'POST', token: authToken, body },
    );
    const detail = parseSafetyProfileDetail(payload);
    if (!detail) throw new Error('Invalid safety profile response.');
    return detail;
  });
}
