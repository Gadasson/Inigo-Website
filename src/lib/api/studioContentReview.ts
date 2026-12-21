import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';

const BASE = '/api/studio/content-review';

export type ContentReviewPerms = {
  can_review: boolean;
  can_publish: boolean;
  can_confirm_safety: boolean;
  can_approve_safety_profiles: boolean;
  can_edit_safety_drafts: boolean;
};

export type ContentReviewPermittedActions = {
  view_queue: boolean;
  view_detail: boolean;
  view_readiness: boolean;
  publish: boolean;
  confirm_safety_review: boolean;
  assign_safety_profiles: boolean;
  view_safety_library: boolean;
  view_safety_drafts: boolean;
  edit_safety_drafts: boolean;
  approve_safety_profiles: boolean;
  manage_safety_profiles: boolean;
  edit_practice_flow: boolean;
  edit_editorial_metadata: boolean;
  return_to_creator: boolean;
};

export type ContentReviewPermissions = ContentReviewPerms & {
  permitted_actions: ContentReviewPermittedActions;
};

export type ContentReviewStatus =
  | 'pending_review'
  | 'offline'
  | 'live'
  | 'draft'
  | 'archived'
  | 'coming_soon'
  | 'unavailable'
  | string;

export type ContentReviewCreator = {
  user_id: number | null;
  username: string | null;
  email: string | null;
  display_name: string | null;
};

export type ContentReviewQueueSafety = {
  safety_review_state: string | null;
  active_assignment_count: number;
};

export type ContentReviewQueuePracticeFlow = {
  flow_curation_state: string | null;
  flow_eligible: boolean;
};

export type ContentReviewQueueReadiness = {
  ready_to_publish: boolean;
  editorial_ready: boolean | null;
  lifecycle_eligible_for_initial_publication: boolean | null;
  eligible_for_initial_publication: boolean | null;
  overall_state: string | null;
  blocking_issue_count: number;
  blocking_issue_codes: string[];
  safety_enforcement_enabled: boolean;
};

export type ContentReviewQueueItem = {
  id: number;
  session_id: string;
  title: string;
  creator: ContentReviewCreator | null;
  thumbnail_url: string | null;
  thumbnail_display_url: string | null;
  duration_minutes: number | null;
  duration_seconds: number | null;
  language: string | null;
  primary_category: string | null;
  category: string | null;
  sub_category_codes: string[];
  status: string;
  is_available: boolean | null;
  review_status: ContentReviewStatus;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  safety: ContentReviewQueueSafety;
  practice_flow: ContentReviewQueuePracticeFlow;
  readiness: ContentReviewQueueReadiness;
};

export type ContentReviewPagination = {
  page: number;
  page_size: number;
  has_next: boolean;
  has_previous?: boolean;
  total_count: number;
  total_pages?: number;
};

export type ContentReviewQueueFilters = {
  review_status: string | null;
  language: string | null;
  primary_category: string | null;
  creator: string | null;
  q: string | null;
};

export type ContentReviewQueueParams = {
  review_status?: string;
  language?: string;
  primary_category?: string;
  creator?: string;
  q?: string;
  page?: number;
  page_size?: number;
};

export type ContentReviewQueueResponse = {
  access: ContentReviewPerms;
  permissions: ContentReviewPermissions;
  filters: ContentReviewQueueFilters;
  results: ContentReviewQueueItem[];
  pagination: ContentReviewPagination;
};

export type ContentReviewIssueSeverity =
  | 'blocking'
  | 'recommendation'
  | 'warning'
  | 'info'
  | string;

export type ContentReviewSectionKey =
  | 'content'
  | 'media'
  | 'taxonomy'
  | 'safety'
  | 'practice_flow'
  | 'publication'
  | string;

export type ContentReviewIssue = {
  code: string;
  severity: ContentReviewIssueSeverity;
  message: string;
  fields?: string[];
  section?: ContentReviewSectionKey;
};

export type ContentReviewSectionState =
  | 'ready'
  | 'blocked'
  | 'warning'
  | 'info'
  | 'not_applicable'
  | string;

export type ContentReviewSectionReport = {
  key: ContentReviewSectionKey;
  state: ContentReviewSectionState;
  issues: ContentReviewIssue[];
  details: Record<string, unknown>;
};

export type ContentReviewReadinessReport = {
  ready_to_publish: boolean;
  editorial_ready: boolean | null;
  lifecycle_eligible_for_initial_publication: boolean | null;
  eligible_for_initial_publication: boolean | null;
  overall_state: string | null;
  review_status?: ContentReviewStatus | null;
  safety_enforcement_enabled: boolean;
  blocking_issue_count: number;
  blocking_issues?: ContentReviewIssue[];
  blocking_issue_codes?: string[];
  sections: Partial<Record<ContentReviewSectionKey, ContentReviewSectionReport>>;
  legacy_publish_ready_codes?: string[];
};

export type ContentReviewCreatorMetadata = {
  title: string | null;
  description: string | null;
  duration: string | null;
  duration_minutes: number | null;
  duration_seconds: number | null;
  difficulty: string | null;
  access_tier: string | null;
  category: string | null;
  primary_category: string | null;
  instructor: string | null;
  guide_id: number | null;
  environment: string | null;
  background_music: string | null;
  background_music_creator: string | null;
  language: string | null;
  sound_gender: string | null;
  tags: string[];
  time_suitability: string[];
  practice_start_audio_seconds: number | null;
  practice_start_video_seconds: number | null;
};

export type ContentReviewEditorialMetadata = {
  access_tier: string | null;
  is_new: boolean | null;
  owner_user_id: number | null;
};

export type ContentReviewTaxonomy = {
  primary_category: string | null;
  category: string | null;
  sub_category_codes: string[];
  library_topic_codes: string[];
  internal_classification_codes: string[];
};

export type ContentReviewMedia = {
  thumbnail_url: string | null;
  thumbnail_display_url: string | null;
  thumbnail_optimization_status: string | null;
  audio_url: string | null;
  video_url: string | null;
  has_audio: boolean;
  has_video: boolean;
  media_type: string | null;
  video_optimization_status: string | null;
  video_optimization_display_status: string | null;
  practice_start_audio_seconds: number | null;
  practice_start_video_seconds: number | null;
};

/** Documented Phase 2 assignment shape from session safety endpoints. */
export type ContentReviewSafetyAssignment = {
  profile_id: number;
  profile_code: string | null;
  sort_order: number;
  has_public_approved_version: boolean;
  approved_title_en: string | null;
  approved_title_he: string | null;
};

export type ContentReviewSafety = {
  safety_review_state: string | null;
  safety_reviewed_at: string | null;
  safety_reviewed_by_id: number | null;
  active_assignment_count: number;
  assignments: ContentReviewSafetyAssignment[];
  catalog_revision?: number | null;
};

export type ContentReviewPracticeFlow = {
  flow_curation_state: string | null;
  flow_eligible: boolean;
  flow_roles: string[];
  energy_direction: string | null;
  intensity: string | null;
  recommended_next_categories: string[];
  avoid_after_categories: string[];
  recommended_next_session_ids: string[];
};

export type ContentReviewPublication = {
  status: string | null;
  is_available: boolean | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  review_status: ContentReviewStatus | null;
};

export type ContentReviewScope = {
  kind: string | null;
  note: string | null;
};

export type ContentReviewSessionDetail = {
  id: number;
  session_id: string;
  review_status: ContentReviewStatus;
  permissions: ContentReviewPermissions;
  creator: ContentReviewCreator | null;
  creator_metadata: ContentReviewCreatorMetadata;
  editorial_metadata: ContentReviewEditorialMetadata;
  taxonomy: ContentReviewTaxonomy;
  media: ContentReviewMedia;
  safety: ContentReviewSafety;
  practice_flow: ContentReviewPracticeFlow;
  publication: ContentReviewPublication;
  readiness: ContentReviewReadinessReport;
  review_scope: ContentReviewScope;
};

export type ContentReviewReadinessResponse = {
  id: number;
  session_id: string;
  permissions: ContentReviewPermissions;
  readiness: ContentReviewReadinessReport;
};

export type ContentReviewAccessResponse = {
  content_review: ContentReviewPerms;
};

export type ContentReviewApiFailure = {
  detail: string;
  code: string | null;
  field: string | null;
  status: number | null;
  details: Record<string, unknown> | null;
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

function emptyPerms(): ContentReviewPerms {
  return {
    can_review: false,
    can_publish: false,
    can_confirm_safety: false,
    can_approve_safety_profiles: false,
    can_edit_safety_drafts: false,
  };
}

function emptyActions(): ContentReviewPermittedActions {
  return {
    view_queue: false,
    view_detail: false,
    view_readiness: false,
    publish: false,
    confirm_safety_review: false,
    assign_safety_profiles: false,
    view_safety_library: false,
    view_safety_drafts: false,
    edit_safety_drafts: false,
    approve_safety_profiles: false,
    manage_safety_profiles: false,
    edit_practice_flow: false,
    edit_editorial_metadata: false,
    return_to_creator: false,
  };
}

export function parseContentReviewPerms(value: unknown): ContentReviewPerms {
  if (!isRecord(value)) return emptyPerms();
  return {
    can_review: value.can_review === true,
    can_publish: value.can_publish === true,
    can_confirm_safety: value.can_confirm_safety === true,
    can_approve_safety_profiles: value.can_approve_safety_profiles === true,
    can_edit_safety_drafts: value.can_edit_safety_drafts === true,
  };
}

export function parseContentReviewPermissions(value: unknown): ContentReviewPermissions {
  const base = parseContentReviewPerms(value);
  const actionsSource = isRecord(value) && isRecord(value.permitted_actions)
    ? value.permitted_actions
    : null;
  const actions = emptyActions();
  if (actionsSource) {
    for (const key of Object.keys(actions) as Array<keyof ContentReviewPermittedActions>) {
      actions[key] = actionsSource[key] === true;
    }
  }
  return { ...base, permitted_actions: actions };
}

function parseCreator(value: unknown): ContentReviewCreator | null {
  if (!isRecord(value)) return null;
  return {
    user_id: asNumber(value.user_id),
    username: asString(value.username),
    email: asString(value.email),
    display_name: asString(value.display_name),
  };
}

function parseIssue(value: unknown): ContentReviewIssue | null {
  if (!isRecord(value) || typeof value.code !== 'string') return null;
  return {
    code: value.code,
    severity: asString(value.severity) ?? 'info',
    message: asString(value.message) ?? '',
    fields: asStringArray(value.fields),
    section: asString(value.section) ?? undefined,
  };
}

function parseIssues(value: unknown): ContentReviewIssue[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseIssue).filter((issue): issue is ContentReviewIssue => issue != null);
}

function parseSection(key: string, value: unknown): ContentReviewSectionReport {
  if (!isRecord(value)) {
    return { key, state: 'info', issues: [], details: {} };
  }
  return {
    key: asString(value.key) ?? key,
    state: asString(value.state) ?? 'info',
    issues: parseIssues(value.issues),
    details: isRecord(value.details) ? value.details : {},
  };
}

function asOptionalBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

export function parseContentReviewReadiness(value: unknown): ContentReviewReadinessReport {
  if (!isRecord(value)) {
    return {
      ready_to_publish: false,
      editorial_ready: null,
      lifecycle_eligible_for_initial_publication: null,
      eligible_for_initial_publication: null,
      overall_state: null,
      safety_enforcement_enabled: false,
      blocking_issue_count: 0,
      blocking_issues: [],
      blocking_issue_codes: [],
      sections: {},
      legacy_publish_ready_codes: [],
    };
  }

  const sectionsRaw = isRecord(value.sections) ? value.sections : {};
  const sections: ContentReviewReadinessReport['sections'] = {};
  for (const [key, sectionValue] of Object.entries(sectionsRaw)) {
    sections[key] = parseSection(key, sectionValue);
  }

  const readyToPublish = value.ready_to_publish === true;
  const editorialReady = asOptionalBoolean(value.editorial_ready);
  return {
    ready_to_publish: readyToPublish,
    editorial_ready: editorialReady ?? (value.ready_to_publish === true ? true : value.ready_to_publish === false ? false : null),
    lifecycle_eligible_for_initial_publication: asOptionalBoolean(
      value.lifecycle_eligible_for_initial_publication,
    ),
    eligible_for_initial_publication: asOptionalBoolean(value.eligible_for_initial_publication),
    overall_state: asString(value.overall_state),
    review_status: asString(value.review_status),
    safety_enforcement_enabled: value.safety_enforcement_enabled === true,
    blocking_issue_count: asNumber(value.blocking_issue_count) ?? 0,
    blocking_issues: parseIssues(value.blocking_issues),
    blocking_issue_codes: asStringArray(value.blocking_issue_codes),
    sections,
    legacy_publish_ready_codes: asStringArray(value.legacy_publish_ready_codes),
  };
}

export function parseSafetyAssignment(value: unknown): ContentReviewSafetyAssignment | null {
  if (!isRecord(value) || typeof value.profile_id !== 'number') return null;
  return {
    profile_id: value.profile_id,
    profile_code: asString(value.profile_code),
    sort_order: asNumber(value.sort_order) ?? 0,
    has_public_approved_version: value.has_public_approved_version === true,
    approved_title_en: asString(value.approved_title_en),
    approved_title_he: asString(value.approved_title_he),
  };
}

export function parseSafetyAssignments(value: unknown): ContentReviewSafetyAssignment[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(parseSafetyAssignment)
    .filter((item): item is ContentReviewSafetyAssignment => item != null)
    .sort((a, b) => a.sort_order - b.sort_order);
}

function parseQueueItem(value: unknown): ContentReviewQueueItem | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  const safety = isRecord(value.safety) ? value.safety : {};
  const practiceFlow = isRecord(value.practice_flow) ? value.practice_flow : {};
  const readiness = isRecord(value.readiness) ? value.readiness : {};
  return {
    id: value.id,
    session_id: asString(value.session_id) ?? String(value.id),
    title: asString(value.title) ?? '',
    creator: parseCreator(value.creator),
    thumbnail_url: asString(value.thumbnail_url),
    thumbnail_display_url: asString(value.thumbnail_display_url),
    duration_minutes: asNumber(value.duration_minutes),
    duration_seconds: asNumber(value.duration_seconds),
    language: asString(value.language),
    primary_category: asString(value.primary_category),
    category: asString(value.category),
    sub_category_codes: asStringArray(value.sub_category_codes),
    status: asString(value.status) ?? '',
    is_available: typeof value.is_available === 'boolean' ? value.is_available : null,
    review_status: asString(value.review_status) ?? 'pending_review',
    published_at: asString(value.published_at),
    created_at: asString(value.created_at),
    updated_at: asString(value.updated_at),
    safety: {
      safety_review_state: asString(safety.safety_review_state),
      active_assignment_count: asNumber(safety.active_assignment_count) ?? 0,
    },
    practice_flow: {
      flow_curation_state: asString(practiceFlow.flow_curation_state),
      flow_eligible: practiceFlow.flow_eligible === true,
    },
    readiness: {
      ready_to_publish: readiness.ready_to_publish === true,
      editorial_ready: asOptionalBoolean(readiness.editorial_ready),
      lifecycle_eligible_for_initial_publication: asOptionalBoolean(
        readiness.lifecycle_eligible_for_initial_publication,
      ),
      eligible_for_initial_publication: asOptionalBoolean(
        readiness.eligible_for_initial_publication,
      ),
      overall_state: asString(readiness.overall_state),
      blocking_issue_count: asNumber(readiness.blocking_issue_count) ?? 0,
      blocking_issue_codes: asStringArray(readiness.blocking_issue_codes),
      safety_enforcement_enabled: readiness.safety_enforcement_enabled === true,
    },
  };
}

async function withToken<T>(
  token: string | null | undefined,
  run: (token: string) => Promise<T>,
): Promise<T> {
  if (!token) {
    throw new StudioApiError('Authentication required.', 401, {
      error: 'Authentication required.',
      code: 'permission_denied',
    });
  }
  return run(token);
}

function buildQuery(params: ContentReviewQueueParams): string {
  const search = new URLSearchParams();
  if (params.review_status) search.set('review_status', params.review_status);
  if (params.language) search.set('language', params.language);
  if (params.primary_category) search.set('primary_category', params.primary_category);
  if (params.creator) search.set('creator', params.creator);
  if (params.q) search.set('q', params.q);
  if (params.page != null) search.set('page', String(params.page));
  if (params.page_size != null) search.set('page_size', String(params.page_size));
  const query = search.toString();
  return query ? `?${query}` : '';
}

export function parseContentReviewApiFailure(error: unknown): ContentReviewApiFailure {
  if (error instanceof StudioApiError) {
    const body = isRecord(error.body) ? error.body : null;
    return {
      detail:
        (body && (asString(body.error) || asString(body.detail) || asString(body.message))) ||
        error.message,
      code: body ? asString(body.code) : null,
      field: body ? asString(body.field) : null,
      status: error.status,
      details: body && isRecord(body.details) ? body.details : null,
    };
  }
  if (error instanceof Error) {
    return { detail: error.message, code: null, field: null, status: null, details: null };
  }
  return {
    detail: 'Something went wrong.',
    code: null,
    field: null,
    status: null,
    details: null,
  };
}

export async function fetchContentReviewAccess(
  token: string | null | undefined,
): Promise<ContentReviewAccessResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(`${BASE}/access/`, {
      token: authToken,
    });
    return {
      content_review: parseContentReviewPerms(payload.content_review),
    };
  });
}

export async function fetchContentReviewQueue(
  params: ContentReviewQueueParams,
  token: string | null | undefined,
): Promise<ContentReviewQueueResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${buildQuery(params)}`,
      { token: authToken },
    );
    const resultsRaw = Array.isArray(payload.results) ? payload.results : [];
    const pagination = isRecord(payload.pagination) ? payload.pagination : {};
    const filters = isRecord(payload.filters) ? payload.filters : {};
    return {
      access: parseContentReviewPerms(payload.access),
      permissions: parseContentReviewPermissions(payload.permissions ?? payload.access),
      filters: {
        review_status: asString(filters.review_status),
        language: asString(filters.language),
        primary_category: asString(filters.primary_category),
        creator: asString(filters.creator),
        q: asString(filters.q),
      },
      results: resultsRaw
        .map(parseQueueItem)
        .filter((item): item is ContentReviewQueueItem => item != null),
      pagination: {
        page: asNumber(pagination.page) ?? 1,
        page_size: asNumber(pagination.page_size) ?? 20,
        has_next: pagination.has_next === true,
        total_count: asNumber(pagination.total_count) ?? 0,
      },
    };
  });
}

function parseCreatorMetadata(value: unknown): ContentReviewCreatorMetadata {
  const source = isRecord(value) ? value : {};
  return {
    title: asString(source.title),
    description: asString(source.description),
    duration: asString(source.duration),
    duration_minutes: asNumber(source.duration_minutes),
    duration_seconds: asNumber(source.duration_seconds),
    difficulty: asString(source.difficulty),
    access_tier: asString(source.access_tier),
    category: asString(source.category),
    primary_category: asString(source.primary_category),
    instructor: asString(source.instructor),
    guide_id: asNumber(source.guide_id),
    environment: asString(source.environment),
    background_music: asString(source.background_music),
    background_music_creator: asString(source.background_music_creator),
    language: asString(source.language),
    sound_gender: asString(source.sound_gender),
    tags: asStringArray(source.tags),
    time_suitability: asStringArray(source.time_suitability),
    practice_start_audio_seconds: asNumber(source.practice_start_audio_seconds),
    practice_start_video_seconds: asNumber(source.practice_start_video_seconds),
  };
}

function parseMedia(value: unknown): ContentReviewMedia {
  const source = isRecord(value) ? value : {};
  return {
    thumbnail_url: asString(source.thumbnail_url),
    thumbnail_display_url: asString(source.thumbnail_display_url),
    thumbnail_optimization_status: asString(source.thumbnail_optimization_status),
    audio_url: asString(source.audio_url),
    video_url: asString(source.video_url),
    has_audio: source.has_audio === true,
    has_video: source.has_video === true,
    media_type: asString(source.media_type),
    video_optimization_status: asString(source.video_optimization_status),
    video_optimization_display_status: asString(source.video_optimization_display_status),
    practice_start_audio_seconds: asNumber(source.practice_start_audio_seconds),
    practice_start_video_seconds: asNumber(source.practice_start_video_seconds),
  };
}

export function parseContentReviewSafety(value: unknown): ContentReviewSafety {
  const source = isRecord(value) ? value : {};
  const assignments = parseSafetyAssignments(source.assignments);
  return {
    safety_review_state: asString(source.safety_review_state),
    safety_reviewed_at: asString(source.safety_reviewed_at),
    safety_reviewed_by_id: asNumber(source.safety_reviewed_by_id),
    active_assignment_count:
      asNumber(source.active_assignment_count) ?? assignments.length,
    assignments,
    catalog_revision: asNumber(source.catalog_revision),
  };
}

function parsePracticeFlow(value: unknown): ContentReviewPracticeFlow {
  const source = isRecord(value) ? value : {};
  return {
    flow_curation_state: asString(source.flow_curation_state),
    flow_eligible: source.flow_eligible === true,
    flow_roles: asStringArray(source.flow_roles),
    energy_direction: asString(source.energy_direction),
    intensity: asString(source.intensity),
    recommended_next_categories: asStringArray(source.recommended_next_categories),
    avoid_after_categories: asStringArray(source.avoid_after_categories),
    recommended_next_session_ids: asStringArray(source.recommended_next_session_ids),
  };
}

export async function fetchContentReviewSession(
  id: number | string,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/`,
      { token: authToken },
    );
    const editorial = isRecord(payload.editorial_metadata) ? payload.editorial_metadata : {};
    const taxonomy = isRecord(payload.taxonomy) ? payload.taxonomy : {};
    const publication = isRecord(payload.publication) ? payload.publication : {};
    const scope = isRecord(payload.review_scope) ? payload.review_scope : {};
    return {
      id: asNumber(payload.id) ?? Number(id),
      session_id: asString(payload.session_id) ?? String(id),
      review_status: asString(payload.review_status) ?? 'pending_review',
      permissions: parseContentReviewPermissions(payload.permissions),
      creator: parseCreator(payload.creator),
      creator_metadata: parseCreatorMetadata(payload.creator_metadata),
      editorial_metadata: {
        access_tier: asString(editorial.access_tier),
        is_new: typeof editorial.is_new === 'boolean' ? editorial.is_new : null,
        owner_user_id: asNumber(editorial.owner_user_id),
      },
      taxonomy: {
        primary_category: asString(taxonomy.primary_category),
        category: asString(taxonomy.category),
        sub_category_codes: asStringArray(taxonomy.sub_category_codes),
        library_topic_codes: asStringArray(taxonomy.library_topic_codes),
        internal_classification_codes: asStringArray(taxonomy.internal_classification_codes),
      },
      media: parseMedia(payload.media),
      safety: parseContentReviewSafety(payload.safety),
      practice_flow: parsePracticeFlow(payload.practice_flow),
      publication: {
        status: asString(publication.status),
        is_available:
          typeof publication.is_available === 'boolean' ? publication.is_available : null,
        published_at: asString(publication.published_at),
        created_at: asString(publication.created_at),
        updated_at: asString(publication.updated_at),
        review_status: asString(publication.review_status),
      },
      readiness: parseContentReviewReadiness(payload.readiness),
      review_scope: {
        kind: asString(scope.kind),
        note: asString(scope.note),
      },
    };
  });
}

export async function fetchContentReviewReadiness(
  id: number | string,
  token: string | null | undefined,
): Promise<ContentReviewReadinessResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/readiness/`,
      { token: authToken },
    );
    // Phase 2 returns readiness fields at the top level; older nested
    // `readiness` objects remain supported.
    const readinessSource = isRecord(payload.readiness) ? payload.readiness : payload;
    return {
      id: asNumber(payload.id) ?? Number(id),
      session_id: asString(payload.session_id) ?? String(id),
      permissions: parseContentReviewPermissions(payload.permissions),
      readiness: parseContentReviewReadiness(readinessSource),
    };
  });
}
