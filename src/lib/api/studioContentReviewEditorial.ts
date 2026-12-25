import { studioFetch } from '@/lib/api/studioApiClient';
import {
  overlayEditorialPermittedActions,
  parseContentReviewEditorialSummary,
  parseContentReviewPermissions,
  parseContentReviewPublicationContract,
  parseContentReviewReadiness,
  type ContentReviewEditorialSummary,
  type ContentReviewPermissions,
  type ContentReviewPermittedActions,
  type ContentReviewPublicationContract,
  type ContentReviewReadinessReport,
  type ContentReviewStatus,
} from '@/lib/api/studioContentReview';

const BASE = '/api/studio/content-review';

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

function asBoolean(value: unknown): boolean {
  return value === true;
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

export type EditorialChoice = {
  value: string;
  label_en: string;
  label_he?: string | null;
  description_en?: string | null;
  description_he?: string | null;
  translation_key?: string | null;
  derives_flow_eligible?: boolean;
  requires_scoring_metadata?: boolean;
  allows_optional_recommendations?: boolean;
};

export type MetadataEditableField =
  | 'title'
  | 'description'
  | 'duration'
  | 'difficulty'
  | 'category'
  | 'primary_category'
  | 'instructor'
  | 'environment'
  | 'background_music'
  | 'background_music_creator'
  | 'language'
  | 'sound_gender'
  | 'access_tier'
  | 'tags'
  | 'time_suitability'
  | 'practice_start_audio_seconds'
  | 'practice_start_video_seconds'
  | 'sub_category_codes'
  | 'library_topic_codes'
  | string;

export type MetadataValues = {
  session_id: string;
  title: string;
  description: string;
  duration: string | null;
  duration_seconds: number | null;
  duration_minutes: number | null;
  difficulty: string;
  category: string;
  primary_category: string;
  instructor: string;
  environment: string;
  background_music: string;
  background_music_creator: string;
  language: string;
  sound_gender: string;
  access_tier: string;
  tags: string[];
  time_suitability: string[];
  practice_start_audio_seconds: number | null;
  practice_start_video_seconds: number | null;
  sub_category_codes: string[];
  library_topic_codes: string[];
  internal_classification_codes: string[];
};

export type MetadataFieldSchemaEntry = {
  editable: boolean;
  material_for_safety: boolean;
  help_en: string;
};

export type SafetyInvalidationInfo = {
  invalidated: boolean;
  reason: string | null;
  changed_material_fields: string[];
  changed_fields: string[];
  previous_safety_review_state: string | null;
  current_safety_review_state: string | null;
};

export type EditorialMetadataResponse = {
  id: number;
  session_id: string;
  review_status: ContentReviewStatus;
  editorial_status: string | null;
  editorial: ContentReviewEditorialSummary | null;
  permissions: ContentReviewPermissions;
  permitted_actions: ContentReviewEditorialSummary['permitted_actions'] | null;
  values: MetadataValues;
  editable_fields: MetadataEditableField[];
  field_schema: Record<string, MetadataFieldSchemaEntry>;
  forbidden_fields: string[];
  choices: Record<string, EditorialChoice[]>;
  safety: {
    safety_review_state: string | null;
    safety_reviewed_at: string | null;
    safety_reviewed_by_id: number | null;
    material_fields: string[];
    invalidation_policy_en: string | null;
  };
  safety_invalidation: SafetyInvalidationInfo | null;
  concurrency: { expected_updated_at: string; token_field: string };
  readiness: ContentReviewReadinessReport;
};

export type MetadataPatchBody = Partial<{
  title: string;
  description: string;
  duration: string;
  difficulty: string;
  category: string;
  primary_category: string;
  instructor: string;
  environment: string;
  background_music: string;
  background_music_creator: string | null;
  language: string;
  sound_gender: string;
  access_tier: string;
  tags: string[];
  time_suitability: string[];
  practice_start_audio_seconds: number | null;
  practice_start_video_seconds: number | null;
  sub_category_codes: string[];
  library_topic_codes: string[];
}> & {
  expected_updated_at: string;
  /** Required by post-publication material metadata edits. */
  confirm_safety?: boolean;
};

export type MetadataSafetyImpactResponse = {
  id: number;
  session_id: string;
  permissions: ContentReviewPermissions;
  current_safety_review_state: string | null;
  changed_material_fields: string[];
  would_invalidate_safety_confirmation: boolean;
  requires_safety_reconfirmation: boolean;
  material_fields: string[];
  note_en: string | null;
};

export type PracticeFlowDecision = 'unchecked' | 'suitable' | 'not_suitable' | string;

export type PracticeFlowSnapshot = {
  flow_curation_state: PracticeFlowDecision;
  flow_eligible: boolean;
  flow_roles: string[];
  energy_direction: string;
  intensity: string;
  recommended_next_categories: string[];
  avoid_after_categories: string[];
  recommended_next_session_ids: string[];
};

export type PracticeFlowResolvedSession = {
  session_id: string;
  found: boolean;
  selectable: boolean;
  reason: string | null;
  is_self: boolean;
  id: number | null;
  title: string | null;
  primary_category: string | null;
  language: string | null;
  status: string | null;
  is_available: boolean | null;
  duration_minutes: number | null;
  thumbnail_url: string | null;
  thumbnail_display_url: string | null;
};

export type PracticeFlowValidationProblem = {
  field: string | null;
  code: string;
  message: string;
  severity: string | null;
  session_id?: string;
};

export type PracticeFlowEditorialPermittedActions = ContentReviewEditorialSummary['permitted_actions'];

export type PracticeFlowResponse = {
  id: number;
  session_id: string;
  review_status: ContentReviewStatus;
  editorial_status: string | null;
  editorial: ContentReviewEditorialSummary | null;
  permitted_actions: PracticeFlowEditorialPermittedActions | null;
  permissions: ContentReviewPermissions;
  editorial_question: {
    id: string;
    prompt_en: string | null;
    prompt_he: string | null;
  };
  decision: PracticeFlowDecision;
  decision_choices: EditorialChoice[];
  values: PracticeFlowSnapshot;
  derived: {
    flow_eligible: boolean;
    suitable_for_flows: boolean;
    explicit_decision: boolean;
  };
  choices: Record<string, EditorialChoice[]>;
  field_schema: Record<string, Record<string, unknown>>;
  field_dependencies: Record<string, unknown>;
  recommendation_signals: Record<string, unknown>;
  stale_metadata_policy: Record<string, unknown>;
  partial_save_contract: Record<string, unknown>;
  resolved_recommended_next_sessions: PracticeFlowResolvedSession[];
  validation_problems: PracticeFlowValidationProblem[];
  concurrency: { expected_updated_at: string; token_field: string };
  publication: ContentReviewPublicationContract | null;
  readiness: ContentReviewReadinessReport & {
    practice_flow_section?: {
      key?: string;
      state: string;
      issues: Array<{
        code: string;
        severity: string;
        message: string;
        fields?: string[];
      }>;
      details?: Record<string, unknown>;
    };
  };
};

export type PracticeFlowPatchBody = Partial<{
  flow_curation_state: PracticeFlowDecision;
  decision: PracticeFlowDecision;
  flow_roles: string[];
  energy_direction: string;
  intensity: string;
  recommended_next_categories: string[];
  avoid_after_categories: string[];
  recommended_next_session_ids: string[];
  clear_scoring_metadata: boolean;
  clear_recommendations: boolean;
  flow_reconfirmed: true;
}> & {
  expected_updated_at: string;
};

export type NextSessionCandidate = {
  id: number;
  session_id: string;
  title: string;
  primary_category: string | null;
  language: string | null;
  status: string | null;
  is_available: boolean | null;
  duration_minutes: number | null;
  thumbnail_url: string | null;
  thumbnail_display_url: string | null;
  selectable: boolean;
};

export type NextSessionCandidatesResponse = {
  id: number;
  session_id: string;
  permissions: ContentReviewPermissions;
  filters: { q: string | null; limit: number };
  results: NextSessionCandidate[];
  notes: string[];
};

function parseChoice(value: unknown): EditorialChoice | null {
  if (!isRecord(value) || typeof value.value !== 'string') return null;
  return {
    value: value.value,
    label_en: asString(value.label_en) ?? value.value,
    label_he: asString(value.label_he),
    description_en: asString(value.description_en),
    description_he: asString(value.description_he),
    translation_key: asString(value.translation_key),
    derives_flow_eligible:
      typeof value.derives_flow_eligible === 'boolean' ? value.derives_flow_eligible : undefined,
    requires_scoring_metadata:
      typeof value.requires_scoring_metadata === 'boolean'
        ? value.requires_scoring_metadata
        : undefined,
    allows_optional_recommendations:
      typeof value.allows_optional_recommendations === 'boolean'
        ? value.allows_optional_recommendations
        : undefined,
  };
}

function parseChoicesMap(value: unknown): Record<string, EditorialChoice[]> {
  if (!isRecord(value)) return {};
  const out: Record<string, EditorialChoice[]> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!Array.isArray(raw)) continue;
    out[key] = raw.map(parseChoice).filter((item): item is EditorialChoice => item != null);
  }
  return out;
}

function parseMetadataValues(value: unknown): MetadataValues {
  const source = isRecord(value) ? value : {};
  return {
    session_id: asString(source.session_id) ?? '',
    title: asString(source.title) ?? '',
    description: asString(source.description) ?? '',
    duration: asString(source.duration),
    duration_seconds: asNumber(source.duration_seconds),
    duration_minutes: asNumber(source.duration_minutes),
    difficulty: asString(source.difficulty) ?? '',
    category: asString(source.category) ?? '',
    primary_category: asString(source.primary_category) ?? '',
    instructor: asString(source.instructor) ?? '',
    environment: asString(source.environment) ?? '',
    background_music: asString(source.background_music) ?? '',
    background_music_creator: asString(source.background_music_creator) ?? '',
    language: asString(source.language) ?? '',
    sound_gender: asString(source.sound_gender) ?? '',
    access_tier: asString(source.access_tier) ?? '',
    tags: asStringArray(source.tags),
    time_suitability: asStringArray(source.time_suitability),
    practice_start_audio_seconds: asNumber(source.practice_start_audio_seconds),
    practice_start_video_seconds: asNumber(source.practice_start_video_seconds),
    sub_category_codes: asStringArray(source.sub_category_codes),
    library_topic_codes: asStringArray(source.library_topic_codes),
    internal_classification_codes: asStringArray(source.internal_classification_codes),
  };
}

function parseFieldSchema(value: unknown): Record<string, MetadataFieldSchemaEntry> {
  if (!isRecord(value)) return {};
  const out: Record<string, MetadataFieldSchemaEntry> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue;
    out[key] = {
      editable: raw.editable !== false,
      material_for_safety: raw.material_for_safety === true,
      help_en: asString(raw.help_en) ?? '',
    };
  }
  return out;
}

function parseSafetyInvalidation(value: unknown): SafetyInvalidationInfo | null {
  if (!isRecord(value)) return null;
  return {
    invalidated: value.invalidated === true,
    reason: asString(value.reason),
    changed_material_fields: asStringArray(value.changed_material_fields),
    changed_fields: asStringArray(value.changed_fields),
    previous_safety_review_state: asString(value.previous_safety_review_state),
    current_safety_review_state: asString(value.current_safety_review_state),
  };
}

function parseReadiness(value: unknown): ContentReviewReadinessReport {
  return parseContentReviewReadiness(value);
}

function parseConcurrency(value: unknown): { expected_updated_at: string; token_field: string } {
  const source = isRecord(value) ? value : {};
  return {
    expected_updated_at: asString(source.expected_updated_at) ?? '',
    token_field: asString(source.token_field) ?? 'expected_updated_at',
  };
}

function parsePracticeFlowPermittedActions(
  value: unknown,
): PracticeFlowEditorialPermittedActions | null {
  if (!isRecord(value)) return null;
  return {
    start_review: value.start_review === true,
    request_changes: value.request_changes === true,
    reject: value.reject === true,
    publish: value.publish === true,
    add_note: value.add_note === true,
    edit_editorial_metadata: value.edit_editorial_metadata === true,
    edit_practice_flow:
      typeof value.edit_practice_flow === 'boolean' ? value.edit_practice_flow : undefined,
    assign_safety_profiles:
      typeof value.assign_safety_profiles === 'boolean' ? value.assign_safety_profiles : undefined,
    confirm_safety_review:
      typeof value.confirm_safety_review === 'boolean' ? value.confirm_safety_review : undefined,
    post_publication_editorial_edit:
      typeof value.post_publication_editorial_edit === 'boolean'
        ? value.post_publication_editorial_edit
        : undefined,
    restore_to_app: typeof value.restore_to_app === 'boolean' ? value.restore_to_app : undefined,
    approve: typeof value.approve === 'boolean' ? value.approve : undefined,
    approve_and_publish:
      typeof value.approve_and_publish === 'boolean' ? value.approve_and_publish : undefined,
    publish_approved:
      typeof value.publish_approved === 'boolean' ? value.publish_approved : undefined,
    take_offline: typeof value.take_offline === 'boolean' ? value.take_offline : undefined,
    restore: typeof value.restore === 'boolean' ? value.restore : undefined,
  };
}

function overlayPracticeFlowPermissions(
  permissions: ContentReviewPermissions,
  permittedActions: unknown,
): ContentReviewPermissions {
  if (!isRecord(permittedActions)) return permissions;
  const nextActions = { ...permissions.permitted_actions };
  for (const key of Object.keys(nextActions) as Array<keyof ContentReviewPermittedActions>) {
    if (typeof permittedActions[key] === 'boolean') {
      nextActions[key] = permittedActions[key];
    }
  }
  return { ...permissions, permitted_actions: nextActions };
}

export function parseEditorialMetadataResponse(value: unknown): EditorialMetadataResponse {
  const source = isRecord(value) ? value : {};
  const safety = isRecord(source.safety) ? source.safety : {};
  const permittedActions = parsePracticeFlowPermittedActions(source.permitted_actions);
  const editorial = overlayEditorialPermittedActions(
    parseContentReviewEditorialSummary(source.editorial),
    source.permitted_actions,
  );
  return {
    id: asNumber(source.id) ?? 0,
    session_id: asString(source.session_id) ?? '',
    review_status: asString(source.review_status) ?? 'pending_review',
    editorial_status:
      asString(source.editorial_status) ?? editorial?.editorial_status ?? null,
    editorial,
    permissions: overlayPracticeFlowPermissions(
      parseContentReviewPermissions(source.permissions),
      source.permitted_actions,
    ),
    permitted_actions: permittedActions,
    values: parseMetadataValues(source.values),
    editable_fields: asStringArray(source.editable_fields),
    field_schema: parseFieldSchema(source.field_schema),
    forbidden_fields: asStringArray(source.forbidden_fields),
    choices: parseChoicesMap(source.choices),
    safety: {
      safety_review_state: asString(safety.safety_review_state),
      safety_reviewed_at: asString(safety.safety_reviewed_at),
      safety_reviewed_by_id: asNumber(safety.safety_reviewed_by_id),
      material_fields: asStringArray(safety.material_fields),
      invalidation_policy_en: asString(safety.invalidation_policy_en),
    },
    safety_invalidation: parseSafetyInvalidation(source.safety_invalidation),
    concurrency: parseConcurrency(source.concurrency),
    readiness: parseReadiness(source.readiness),
  };
}

function parseFlowSnapshot(value: unknown): PracticeFlowSnapshot {
  const source = isRecord(value) ? value : {};
  return {
    flow_curation_state: asString(source.flow_curation_state) ?? 'unchecked',
    flow_eligible: asBoolean(source.flow_eligible),
    flow_roles: asStringArray(source.flow_roles),
    energy_direction: asString(source.energy_direction) ?? '',
    intensity: asString(source.intensity) ?? '',
    recommended_next_categories: asStringArray(source.recommended_next_categories),
    avoid_after_categories: asStringArray(source.avoid_after_categories),
    recommended_next_session_ids: asStringArray(source.recommended_next_session_ids),
  };
}

function parseResolvedSessions(value: unknown): PracticeFlowResolvedSession[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!isRecord(item) || typeof item.session_id !== 'string') return null;
      return {
        session_id: item.session_id,
        found: item.found === true,
        selectable: item.selectable === true,
        reason: asString(item.reason),
        is_self: item.is_self === true,
        id: asNumber(item.id),
        title: asString(item.title),
        primary_category: asString(item.primary_category),
        language: asString(item.language),
        status: asString(item.status),
        is_available: typeof item.is_available === 'boolean' ? item.is_available : null,
        duration_minutes: asNumber(item.duration_minutes),
        thumbnail_url: asString(item.thumbnail_url),
        thumbnail_display_url: asString(item.thumbnail_display_url),
      };
    })
    .filter((item): item is PracticeFlowResolvedSession => item != null);
}

function parseValidationProblems(value: unknown): PracticeFlowValidationProblem[] {
  if (!Array.isArray(value)) return [];
  const out: PracticeFlowValidationProblem[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.code !== 'string') continue;
    out.push({
      field: asString(item.field),
      code: item.code,
      message: asString(item.message) ?? '',
      severity: asString(item.severity),
      session_id: asString(item.session_id) ?? undefined,
    });
  }
  return out;
}

export function parsePracticeFlowResponse(value: unknown): PracticeFlowResponse {
  const source = isRecord(value) ? value : {};
  const question = isRecord(source.editorial_question) ? source.editorial_question : {};
  const derived = isRecord(source.derived) ? source.derived : {};
  const readinessRaw = isRecord(source.readiness) ? source.readiness : {};
  const sectionRaw = isRecord(readinessRaw.practice_flow_section)
    ? readinessRaw.practice_flow_section
    : null;
  const readiness = parseReadiness(source.readiness) as PracticeFlowResponse['readiness'];
  if (sectionRaw) {
    readiness.practice_flow_section = {
      key: asString(sectionRaw.key) ?? undefined,
      state: asString(sectionRaw.state) ?? 'info',
      issues: Array.isArray(sectionRaw.issues)
        ? sectionRaw.issues
            .map((issue) => {
              if (!isRecord(issue) || typeof issue.code !== 'string') return null;
              return {
                code: issue.code,
                severity: asString(issue.severity) ?? 'info',
                message: asString(issue.message) ?? '',
                fields: asStringArray(issue.fields),
              };
            })
            .filter((issue): issue is NonNullable<typeof issue> => issue != null)
        : [],
      details: isRecord(sectionRaw.details) ? sectionRaw.details : {},
    };
  }

  const editorial = overlayEditorialPermittedActions(
    parseContentReviewEditorialSummary(source.editorial),
    source.permitted_actions,
  );
  const permittedActions =
    parsePracticeFlowPermittedActions(source.permitted_actions) ??
    editorial?.permitted_actions ??
    null;
  const editorialWithActions = editorial;

  return {
    id: asNumber(source.id) ?? 0,
    session_id: asString(source.session_id) ?? '',
    review_status: asString(source.review_status) ?? 'pending_review',
    editorial_status:
      asString(source.editorial_status) ?? editorialWithActions?.editorial_status ?? null,
    editorial: editorialWithActions,
    permitted_actions: permittedActions,
    permissions: overlayPracticeFlowPermissions(
      parseContentReviewPermissions(source.permissions),
      source.permitted_actions,
    ),
    editorial_question: {
      id: asString(question.id) ?? 'practice_flow_suitability',
      prompt_en: asString(question.prompt_en),
      prompt_he: asString(question.prompt_he),
    },
    decision: asString(source.decision) ?? parseFlowSnapshot(source.values).flow_curation_state,
    decision_choices: Array.isArray(source.decision_choices)
      ? source.decision_choices
          .map(parseChoice)
          .filter((item): item is EditorialChoice => item != null)
      : [],
    values: parseFlowSnapshot(source.values),
    derived: {
      flow_eligible: asBoolean(derived.flow_eligible),
      suitable_for_flows: asBoolean(derived.suitable_for_flows),
      explicit_decision: asBoolean(derived.explicit_decision),
    },
    choices: parseChoicesMap(source.choices),
    field_schema: isRecord(source.field_schema)
      ? (source.field_schema as Record<string, Record<string, unknown>>)
      : {},
    field_dependencies: isRecord(source.field_dependencies) ? source.field_dependencies : {},
    recommendation_signals: isRecord(source.recommendation_signals)
      ? source.recommendation_signals
      : {},
    stale_metadata_policy: isRecord(source.stale_metadata_policy)
      ? source.stale_metadata_policy
      : {},
    partial_save_contract: isRecord(source.partial_save_contract)
      ? source.partial_save_contract
      : {},
    resolved_recommended_next_sessions: parseResolvedSessions(
      source.resolved_recommended_next_sessions,
    ),
    validation_problems: parseValidationProblems(source.validation_problems),
    concurrency: parseConcurrency(source.concurrency),
    publication: isRecord(source.publication)
      ? parseContentReviewPublicationContract(source.publication)
      : null,
    readiness,
  };
}

export async function fetchEditorialMetadata(
  sessionId: number | string,
  token: string | null | undefined,
): Promise<EditorialMetadataResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(
      `${BASE}/guided-sessions/${sessionId}/metadata/`,
      { token: authToken },
    );
    return parseEditorialMetadataResponse(payload);
  });
}

export async function patchEditorialMetadata(
  sessionId: number | string,
  body: MetadataPatchBody,
  token: string | null | undefined,
): Promise<EditorialMetadataResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(
      `${BASE}/guided-sessions/${sessionId}/metadata/`,
      { method: 'PATCH', token: authToken, body },
    );
    return parseEditorialMetadataResponse(payload);
  });
}

export function parseMetadataSafetyImpactResponse(
  payload: Record<string, unknown>,
): MetadataSafetyImpactResponse {
  return {
    id: asNumber(payload.id) ?? 0,
    session_id: asString(payload.session_id) ?? '',
    permissions: parseContentReviewPermissions(payload.permissions),
    current_safety_review_state: asString(payload.current_safety_review_state),
    changed_material_fields: asStringArray(payload.changed_material_fields),
    would_invalidate_safety_confirmation: payload.would_invalidate_safety_confirmation === true,
    requires_safety_reconfirmation: payload.requires_safety_reconfirmation === true,
    material_fields: asStringArray(payload.material_fields),
    note_en: asString(payload.note_en),
  };
}

export async function previewMetadataSafetyImpact(
  sessionId: number | string,
  body: Omit<MetadataPatchBody, 'expected_updated_at'> &
    Partial<Pick<MetadataPatchBody, 'expected_updated_at'>>,
  token: string | null | undefined,
): Promise<MetadataSafetyImpactResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/metadata/safety-impact/`,
      { method: 'POST', token: authToken, body },
    );
    return parseMetadataSafetyImpactResponse(payload);
  });
}

export async function fetchPracticeFlow(
  sessionId: number | string,
  token: string | null | undefined,
): Promise<PracticeFlowResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(
      `${BASE}/guided-sessions/${sessionId}/practice-flow/`,
      { token: authToken },
    );
    return parsePracticeFlowResponse(payload);
  });
}

export async function patchPracticeFlow(
  sessionId: number | string,
  body: PracticeFlowPatchBody,
  token: string | null | undefined,
): Promise<PracticeFlowResponse> {
  return withToken(token, async (authToken) => {
    // Never send flow_eligible — server-derived only.
    const { ...safeBody } = body as PracticeFlowPatchBody & {
      flow_eligible?: unknown;
      flow_reconfirmed?: unknown;
    };
    if ('flow_eligible' in safeBody) {
      delete (safeBody as { flow_eligible?: unknown }).flow_eligible;
    }
    // Only an explicit JSON boolean true may reconfirm. Omit every other value.
    if (safeBody.flow_reconfirmed !== true) {
      delete safeBody.flow_reconfirmed;
    }
    const payload = await studioFetch<unknown>(
      `${BASE}/guided-sessions/${sessionId}/practice-flow/`,
      { method: 'PATCH', token: authToken, body: safeBody },
    );
    return parsePracticeFlowResponse(payload);
  });
}

export async function fetchNextSessionCandidates(
  sessionId: number | string,
  params: { q?: string; limit?: number },
  token: string | null | undefined,
): Promise<NextSessionCandidatesResponse> {
  return withToken(token, async (authToken) => {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.limit != null) search.set('limit', String(params.limit));
    const query = search.toString();
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${sessionId}/practice-flow/next-session-candidates/${
        query ? `?${query}` : ''
      }`,
      { token: authToken },
    );
    const filters = isRecord(payload.filters) ? payload.filters : {};
    const resultsRaw = Array.isArray(payload.results) ? payload.results : [];
    return {
      id: asNumber(payload.id) ?? 0,
      session_id: asString(payload.session_id) ?? '',
      permissions: parseContentReviewPermissions(payload.permissions),
      filters: {
        q: asString(filters.q),
        limit: asNumber(filters.limit) ?? 20,
      },
      results: resultsRaw
        .map((item) => {
          if (!isRecord(item) || typeof item.session_id !== 'string') return null;
          return {
            id: asNumber(item.id) ?? 0,
            session_id: item.session_id,
            title: asString(item.title) ?? '',
            primary_category: asString(item.primary_category),
            language: asString(item.language),
            status: asString(item.status),
            is_available: typeof item.is_available === 'boolean' ? item.is_available : null,
            duration_minutes: asNumber(item.duration_minutes),
            thumbnail_url: asString(item.thumbnail_url),
            thumbnail_display_url: asString(item.thumbnail_display_url),
            selectable: item.selectable !== false,
          };
        })
        .filter((item): item is NextSessionCandidate => item != null),
      notes: asStringArray(payload.notes),
    };
  });
}
