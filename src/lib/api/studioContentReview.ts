import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';
import type {
  ContentReviewEditorialNote,
  ContentReviewEditorialSummary,
  ContentReviewHistoryEvent,
} from '@/lib/studio/contentReviewLifecycle';

export type {
  ContentReviewEditorialNote,
  ContentReviewEditorialSummary,
  ContentReviewHistoryEvent,
};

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
  start_review: boolean;
  request_changes: boolean;
  reject: boolean;
  add_note: boolean;
  approve_media_replacement?: boolean;
  reject_media_replacement?: boolean;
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

export type ContentReviewInstructorSummary = {
  guide_id: number | null;
  display_name: string | null;
  profile_image: string | null;
  slug: string | null;
  instructor: string | null;
  ownership_resolution: 'creator_owned' | 'platform_owned' | null;
};

export type ContentReviewUploadedBy = {
  user_id: number | null;
  display_name: string | null;
};

export type ContentReviewQueueItem = {
  id: number;
  session_id: string;
  title: string;
  creator: ContentReviewCreator | null;
  instructor_summary: ContentReviewInstructorSummary | null;
  uploaded_by: ContentReviewUploadedBy | null;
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
  editorial_status: string | null;
  review_round: number | null;
  original_submitted_at: string | null;
  latest_submitted_at: string | null;
  last_reviewer_user_id: number | null;
  last_reviewer_display_name: string | null;
  submitted_for_review_at: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  safety: ContentReviewQueueSafety;
  practice_flow: ContentReviewQueuePracticeFlow;
  readiness: ContentReviewQueueReadiness;
  editorial: ContentReviewEditorialSummary | null;
  review_tasks: ContentReviewTaskType[];
  review_task_type: string | null;
  media_replacement: ContentReviewMediaReplacementSummary | null;
};

export type ContentReviewTaskType = 'initial_publication' | 'media_replacement' | 'restoration';
export type ContentReviewMediaReplacementSummary = {
  id: number; generation: string; media_role: 'audio' | 'video' | 'thumbnail' | string;
  status: string; submitted_at: string | null;
};
export type ContentReviewMediaReplacement = ContentReviewMediaReplacementSummary & {
  processing_error: string;
  submission: { submitted_at: string | null; uploaded_at: string | null; submitted_by: ContentReviewUploadedBy | null };
  current: ContentReviewReplacementAsset;
  proposed: ContentReviewReplacementAsset;
  approval: { eligible: boolean; blocking_reasons: Array<{code: string; message: string}>; self_approval_required: boolean; self_approval: boolean; required_confirmation: string[]; permissions: Record<string, unknown> };
  reviewed_at: string | null; reviewed_by: ContentReviewUploadedBy | null; rejection_reason: string;
};
export type ContentReviewReplacementAsset = { preview_url: string; duration_seconds: number | null; size_bytes: number | null; content_type: string | null; extension: string | null; metadata: Record<string, unknown> };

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
  editorial_status: string | null;
  management: string | null;
  language: string | null;
  primary_category: string | null;
  creator: string | null;
  q: string | null;
};

export type ContentReviewQueueParams = {
  review_status?: string;
  editorial_status?: string;
  management?: string;
  language?: string;
  primary_category?: string;
  creator?: string;
  q?: string;
  task_type?: 'media_replacement' | 'restoration' | 'initial_publication';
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
  /** Present when the backend exposes the Phase 4A publication contract. */
  publication?: ContentReviewPublicationContract | null;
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
  /** `null` means the payload omitted the field. Never treat that as unapproved. */
  has_public_approved_version: boolean | null;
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

export type ContentReviewPublicationBlockingReason = {
  code: string;
  severity: ContentReviewIssueSeverity;
  message: string;
  section?: ContentReviewSectionKey;
  fields?: string[];
};

export type ContentReviewRestorationBlocker = {
  code: string;
  message: string;
  section?: ContentReviewSectionKey;
};

export type ContentReviewPublicationConcurrency = {
  expected_updated_at: string;
  expected_catalog_revision: number | null;
};

export type ContentReviewPublicationApproval = {
  kind: string | null;
  source: string | null;
  reviewer_user_id: number | null;
  reviewer_display_name: string | null;
  confirmed_at: string | null;
  published_at: string | null;
  reviewed_updated_at: string | null;
  catalog_revision: number | null;
};

export type ContentReviewPublicationContract = {
  human_confirmation_required: boolean | null;
  confirmation_field: string | null;
  permitted: boolean | null;
  technically_ready: boolean | null;
  lifecycle_eligible: boolean | null;
  can_publish_now: boolean | null;
  concurrency: ContentReviewPublicationConcurrency | null;
  approval: ContentReviewPublicationApproval | null;
  blocking_reasons: ContentReviewPublicationBlockingReason[];
  submitted_for_review_at: string | null;
  restoration_blockers?: ContentReviewRestorationBlocker[];
};

export type ContentReviewPublication = {
  status: string | null;
  is_available: boolean | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  review_status: ContentReviewStatus | null;
} & ContentReviewPublicationContract;

export type ContentReviewPublishBody = {
  expected_updated_at: string;
  expected_catalog_revision: number;
  content_review_confirmed: true;
};

export type ContentReviewStartReviewBody = {
  expected_updated_at?: string;
};

export type ContentReviewConcurrencyBody = {
  expected_updated_at: string;
};

export type ContentReviewRequestChangesBody = {
  message: string;
  expected_updated_at: string;
};

export type ContentReviewRejectBody = {
  message: string;
  expected_updated_at: string;
  rejection_confirmed: true;
};

export type ContentReviewNotesResponse = {
  id: number;
  session_id: string;
  notes: ContentReviewEditorialNote[];
};

export type ContentReviewHistoryResponse = {
  id: number;
  session_id: string;
  editorial: ContentReviewEditorialSummary | null;
  history: ContentReviewHistoryEvent[];
  media_replacements: Array<{revision_id: number; generation: string; media_role: string; status: string; submitted_at: string | null; submitted_by: ContentReviewUploadedBy | null; ready_at: string | null; reviewed_at: string | null; reviewed_by: ContentReviewUploadedBy | null; rejection_reason: string; self_approval: boolean}>;
};

export type ContentReviewScope = {
  kind: string | null;
  note: string | null;
};

export type ContentReviewSessionDetail = {
  id: number;
  session_id: string;
  review_status: ContentReviewStatus;
  editorial_status: string | null;
  editorial: ContentReviewEditorialSummary | null;
  permissions: ContentReviewPermissions;
  creator: ContentReviewCreator | null;
  instructor_summary: ContentReviewInstructorSummary | null;
  uploaded_by: ContentReviewUploadedBy | null;
  creator_metadata: ContentReviewCreatorMetadata;
  editorial_metadata: ContentReviewEditorialMetadata;
  taxonomy: ContentReviewTaxonomy;
  media: ContentReviewMedia;
  media_replacement: ContentReviewMediaReplacement | null;
  safety: ContentReviewSafety;
  practice_flow: ContentReviewPracticeFlow;
  publication: ContentReviewPublication;
  readiness: ContentReviewReadinessReport;
  review_scope: ContentReviewScope;
};

export function canApproveContentReviewMediaReplacement(
  detail: Pick<ContentReviewSessionDetail, 'permissions' | 'media_replacement'>,
): boolean {
  return (
    detail.permissions.permitted_actions.approve_media_replacement === true &&
    detail.media_replacement?.approval.eligible === true
  );
}

export function mergeContentReviewMediaReplacementRefresh(
  current: ContentReviewSessionDetail,
  refreshed: ContentReviewSessionDetail,
): ContentReviewSessionDetail {
  return {
    ...current,
    permissions: refreshed.permissions,
    media_replacement: refreshed.media_replacement,
  };
}

export type ContentReviewReadinessResponse = {
  id: number;
  session_id: string;
  permissions: ContentReviewPermissions;
  readiness: ContentReviewReadinessReport;
  publication: ContentReviewPublicationContract | null;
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
  issues: ContentReviewIssue[];
  readiness: ContentReviewReadinessReport | null;
  body: Record<string, unknown> | null;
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
    start_review: false,
    request_changes: false,
    reject: false,
    add_note: false,
    approve_media_replacement: false,
    reject_media_replacement: false,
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

export function parseContentReviewEditorialSummary(
  value: unknown,
): ContentReviewEditorialSummary | null {
  if (!isRecord(value)) return null;
  const actions = isRecord(value.permitted_actions) ? value.permitted_actions : {};
  const feedback = isRecord(value.creator_feedback) ? value.creator_feedback : null;
  const message = asString(feedback?.message)?.trim() ?? '';
  return {
    editorial_status: asString(value.editorial_status),
    review_round: asInteger(value.review_round),
    original_submitted_at: asString(value.original_submitted_at),
    latest_submitted_at: asString(value.latest_submitted_at),
    review_started_at: asString(value.review_started_at),
    last_reviewer_user_id: asInteger(value.last_reviewer_user_id),
    last_reviewer_display_name: asDisplayName(value.last_reviewer_display_name),
    flow_reconfirmation_required: value.flow_reconfirmation_required === true,
    creator_feedback: message
      ? { message, at: asString(feedback?.at) }
      : null,
    approval_current:
      typeof value.approval_current === 'boolean' ? value.approval_current : null,
    permitted_actions: {
      start_review: actions.start_review === true,
      request_changes: actions.request_changes === true,
      reject: actions.reject === true,
      publish: actions.publish === true,
      add_note: actions.add_note === true,
      edit_editorial_metadata: actions.edit_editorial_metadata === true,
      edit_practice_flow:
        typeof actions.edit_practice_flow === 'boolean' ? actions.edit_practice_flow : undefined,
      assign_safety_profiles:
        typeof actions.assign_safety_profiles === 'boolean'
          ? actions.assign_safety_profiles
          : undefined,
      confirm_safety_review:
        typeof actions.confirm_safety_review === 'boolean'
          ? actions.confirm_safety_review
          : undefined,
      post_publication_editorial_edit:
        typeof actions.post_publication_editorial_edit === 'boolean'
          ? actions.post_publication_editorial_edit
          : undefined,
      restore_to_app:
        typeof actions.restore_to_app === 'boolean' ? actions.restore_to_app : undefined,
      approve: typeof actions.approve === 'boolean' ? actions.approve : undefined,
      approve_and_publish:
        typeof actions.approve_and_publish === 'boolean'
          ? actions.approve_and_publish
          : undefined,
      publish_approved:
        typeof actions.publish_approved === 'boolean' ? actions.publish_approved : undefined,
      take_offline: typeof actions.take_offline === 'boolean' ? actions.take_offline : undefined,
      restore: typeof actions.restore === 'boolean' ? actions.restore : undefined,
    },
  };
}

function overlayBooleanAction(
  current: boolean | undefined,
  incoming: unknown,
): boolean | undefined {
  return typeof incoming === 'boolean' ? incoming : current;
}

function overlayRequiredAction(current: boolean, incoming: unknown): boolean {
  return typeof incoming === 'boolean' ? incoming : current;
}

/**
 * Overlay lifecycle-aware permitted_actions from queue, detail, metadata,
 * Practice Flow, or safety GET onto the editorial summary.
 * Capability-wide `permissions.permitted_actions` must not be used here.
 */
export function overlayEditorialPermittedActions(
  editorial: ContentReviewEditorialSummary | null,
  actions: unknown,
): ContentReviewEditorialSummary | null {
  if (!isRecord(actions)) return editorial;
  const base = editorial ?? parseContentReviewEditorialSummary({ permitted_actions: {} });
  if (!base) return editorial;
  return {
    ...base,
    permitted_actions: {
      ...base.permitted_actions,
      start_review: overlayRequiredAction(base.permitted_actions.start_review, actions.start_review),
      request_changes: overlayRequiredAction(
        base.permitted_actions.request_changes,
        actions.request_changes,
      ),
      reject: overlayRequiredAction(base.permitted_actions.reject, actions.reject),
      publish: overlayRequiredAction(base.permitted_actions.publish, actions.publish),
      add_note: overlayRequiredAction(base.permitted_actions.add_note, actions.add_note),
      edit_editorial_metadata: overlayRequiredAction(
        base.permitted_actions.edit_editorial_metadata,
        actions.edit_editorial_metadata,
      ),
      edit_practice_flow: overlayBooleanAction(
        base.permitted_actions.edit_practice_flow,
        actions.edit_practice_flow,
      ),
      assign_safety_profiles: overlayBooleanAction(
        base.permitted_actions.assign_safety_profiles,
        actions.assign_safety_profiles,
      ),
      confirm_safety_review: overlayBooleanAction(
        base.permitted_actions.confirm_safety_review,
        actions.confirm_safety_review,
      ),
      post_publication_editorial_edit: overlayBooleanAction(
        base.permitted_actions.post_publication_editorial_edit,
        actions.post_publication_editorial_edit,
      ),
      restore_to_app: overlayBooleanAction(
        base.permitted_actions.restore_to_app,
        actions.restore_to_app,
      ),
      approve: overlayBooleanAction(base.permitted_actions.approve, actions.approve),
      approve_and_publish: overlayBooleanAction(
        base.permitted_actions.approve_and_publish,
        actions.approve_and_publish,
      ),
      publish_approved: overlayBooleanAction(
        base.permitted_actions.publish_approved,
        actions.publish_approved,
      ),
      take_offline: overlayBooleanAction(
        base.permitted_actions.take_offline,
        actions.take_offline,
      ),
      restore: overlayBooleanAction(base.permitted_actions.restore, actions.restore),
    },
  };
}

export function parseContentReviewEditorialNote(
  value: unknown,
): ContentReviewEditorialNote | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  const body = asString(value.body)?.trim() ?? '';
  if (!body) return null;
  return {
    id: value.id,
    author_user_id: asInteger(value.author_user_id),
    author_display_name: asDisplayName(value.author_display_name),
    review_round: asInteger(value.review_round),
    body,
    created_at: asString(value.created_at),
  };
}

export function parseContentReviewHistoryEvent(
  value: unknown,
): ContentReviewHistoryEvent | null {
  if (!isRecord(value) || typeof value.kind !== 'string') return null;
  return {
    source: asString(value.source),
    kind: value.kind,
    actor_user_id: asInteger(value.actor_user_id),
    actor_display_name: asDisplayName(value.actor_display_name),
    review_round: asInteger(value.review_round),
    message: asString(value.message) ?? '',
    created_at: asString(value.created_at),
  };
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

export function parseInstructorSummary(value: unknown): ContentReviewInstructorSummary | null {
  if (!isRecord(value)) return null;
  const ownership =
    value.ownership_resolution === 'creator_owned' || value.ownership_resolution === 'platform_owned'
      ? value.ownership_resolution
      : null;
  return {
    guide_id: asNumber(value.guide_id),
    display_name: asString(value.display_name),
    profile_image: asString(value.profile_image),
    slug: asString(value.slug),
    instructor: asString(value.instructor),
    ownership_resolution: ownership,
  };
}

export function parseUploadedBy(value: unknown): ContentReviewUploadedBy | null {
  if (!isRecord(value)) return null;
  const displayName = asString(value.display_name);
  if (!displayName && asNumber(value.user_id) == null) return null;
  return {
    user_id: asNumber(value.user_id),
    display_name: displayName,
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

function asInteger(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  return null;
}

function asDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.trim();
}

export function emptyPublicationContract(): ContentReviewPublicationContract {
  return {
    human_confirmation_required: null,
    confirmation_field: null,
    permitted: null,
    technically_ready: null,
    lifecycle_eligible: null,
    can_publish_now: null,
    concurrency: null,
    approval: null,
    blocking_reasons: [],
    submitted_for_review_at: null,
    restoration_blockers: [],
  };
}

function parseRestorationBlocker(value: unknown): ContentReviewRestorationBlocker | null {
  if (!isRecord(value) || typeof value.code !== 'string') return null;
  return {
    code: value.code,
    message: asString(value.message) ?? '',
    section: asString(value.section) ?? undefined,
  };
}

function parsePublicationBlockingReason(
  value: unknown,
): ContentReviewPublicationBlockingReason | null {
  if (!isRecord(value) || typeof value.code !== 'string') return null;
  return {
    code: value.code,
    severity: asString(value.severity) ?? 'blocking',
    message: asString(value.message) ?? '',
    section: asString(value.section) ?? undefined,
    fields: asStringArray(value.fields),
  };
}

function parsePublicationApproval(value: unknown): ContentReviewPublicationApproval | null {
  if (!isRecord(value)) return null;
  return {
    kind: asString(value.kind),
    source: asString(value.source),
    reviewer_user_id: asNumber(value.reviewer_user_id),
    reviewer_display_name: asDisplayName(value.reviewer_display_name),
    confirmed_at: asString(value.confirmed_at),
    published_at: asString(value.published_at),
    reviewed_updated_at: asString(value.reviewed_updated_at),
    catalog_revision: asInteger(value.catalog_revision),
  };
}

function parsePublicationConcurrency(
  value: unknown,
): ContentReviewPublicationConcurrency | null {
  if (!isRecord(value)) return null;
  const expectedUpdatedAt = asString(value.expected_updated_at) ?? '';
  const expectedCatalogRevision = asInteger(value.expected_catalog_revision);
  if (!expectedUpdatedAt && expectedCatalogRevision == null) return null;
  return {
    expected_updated_at: expectedUpdatedAt,
    expected_catalog_revision: expectedCatalogRevision,
  };
}

/** Parse Phase 4A publication fields without inventing eligibility. */
export function parseContentReviewPublicationContract(
  value: unknown,
): ContentReviewPublicationContract {
  if (!isRecord(value)) return emptyPublicationContract();
  const reasonsRaw = Array.isArray(value.blocking_reasons) ? value.blocking_reasons : [];
  const restorationRaw = Array.isArray(value.restoration_blockers)
    ? value.restoration_blockers
    : [];
  return {
    human_confirmation_required: asOptionalBoolean(value.human_confirmation_required),
    confirmation_field: asString(value.confirmation_field),
    permitted: asOptionalBoolean(value.permitted),
    technically_ready: asOptionalBoolean(value.technically_ready),
    lifecycle_eligible: asOptionalBoolean(value.lifecycle_eligible),
    can_publish_now: asOptionalBoolean(value.can_publish_now),
    concurrency: parsePublicationConcurrency(value.concurrency),
    approval: parsePublicationApproval(value.approval),
    blocking_reasons: reasonsRaw
      .map(parsePublicationBlockingReason)
      .filter((reason): reason is ContentReviewPublicationBlockingReason => reason != null),
    submitted_for_review_at: asString(value.submitted_for_review_at),
    restoration_blockers: restorationRaw
      .map(parseRestorationBlocker)
      .filter((reason): reason is ContentReviewRestorationBlocker => reason != null),
  };
}

export function parseContentReviewPublication(value: unknown): ContentReviewPublication {
  const source = isRecord(value) ? value : {};
  return {
    status: asString(source.status),
    is_available: typeof source.is_available === 'boolean' ? source.is_available : null,
    published_at: asString(source.published_at),
    created_at: asString(source.created_at),
    updated_at: asString(source.updated_at),
    review_status: asString(source.review_status),
    ...parseContentReviewPublicationContract(source),
  };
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
      publication: null,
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
    publication: isRecord(value.publication)
      ? parseContentReviewPublicationContract(value.publication)
      : null,
  };
}

export function parseSafetyAssignment(value: unknown): ContentReviewSafetyAssignment | null {
  if (!isRecord(value) || typeof value.profile_id !== 'number') return null;
  return {
    profile_id: value.profile_id,
    profile_code: asString(value.profile_code),
    sort_order: asNumber(value.sort_order) ?? 0,
    has_public_approved_version: asOptionalBoolean(value.has_public_approved_version),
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

export function parseContentReviewQueueItem(value: unknown): ContentReviewQueueItem | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  const safety = isRecord(value.safety) ? value.safety : {};
  const practiceFlow = isRecord(value.practice_flow) ? value.practice_flow : {};
  const readiness = isRecord(value.readiness) ? value.readiness : {};
  return {
    id: value.id,
    session_id: asString(value.session_id) ?? String(value.id),
    title: asString(value.title) ?? '',
    creator: parseCreator(value.creator),
    instructor_summary: parseInstructorSummary(value.instructor_summary),
    uploaded_by: parseUploadedBy(value.uploaded_by),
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
    editorial_status: asString(value.editorial_status),
    review_round: asInteger(value.review_round),
    original_submitted_at: asString(value.original_submitted_at),
    latest_submitted_at: asString(value.latest_submitted_at),
    last_reviewer_user_id: asInteger(value.last_reviewer_user_id),
    last_reviewer_display_name: asDisplayName(value.last_reviewer_display_name),
    submitted_for_review_at: asString(value.submitted_for_review_at),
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
    editorial: overlayEditorialPermittedActions(
      parseContentReviewEditorialSummary(value.editorial),
      value.permitted_actions,
    ),
    review_tasks: Array.isArray(value.review_tasks) ? value.review_tasks.filter((task): task is ContentReviewTaskType => task === 'initial_publication' || task === 'media_replacement' || task === 'restoration') : [],
    review_task_type: asString(value.review_task_type),
    media_replacement: parseMediaReplacementSummary(value.media_replacement),
  };
}

function parseMediaReplacementSummary(value: unknown): ContentReviewMediaReplacementSummary | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  return { id: value.id, generation: asString(value.generation) ?? '', media_role: asString(value.media_role) ?? '', status: asString(value.status) ?? '', submitted_at: asString(value.submitted_at) };
}

function parseReplacementAsset(value: unknown): ContentReviewReplacementAsset {
  const row = isRecord(value) ? value : {};
  return { preview_url: asString(row.preview_url) ?? '', duration_seconds: asNumber(row.duration_seconds), size_bytes: asNumber(row.size_bytes), content_type: asString(row.content_type), extension: asString(row.extension), metadata: isRecord(row.metadata) ? row.metadata : {} };
}

function parseMediaReplacement(value: unknown): ContentReviewMediaReplacement | null {
  const summary = parseMediaReplacementSummary(value);
  if (!summary || !isRecord(value)) return null;
  const submission = isRecord(value.submission) ? value.submission : {};
  const approval = isRecord(value.approval) ? value.approval : {};
  const reasons = Array.isArray(approval.blocking_reasons) ? approval.blocking_reasons.filter(isRecord).map((item) => ({ code: asString(item.code) ?? '', message: asString(item.message) ?? '' })) : [];
  return { ...summary, processing_error: asString(value.processing_error) ?? '', submission: { submitted_at: asString(submission.submitted_at) ?? summary.submitted_at, uploaded_at: asString(submission.uploaded_at), submitted_by: parseUploadedBy(submission.submitted_by) }, current: parseReplacementAsset(value.current), proposed: parseReplacementAsset(value.proposed), approval: { eligible: approval.eligible === true, blocking_reasons: reasons, self_approval_required: approval.self_approval_required === true, self_approval: approval.self_approval === true, required_confirmation: asStringArray(approval.required_confirmation), permissions: isRecord(approval.permissions) ? approval.permissions : {} }, reviewed_at: asString(value.reviewed_at), reviewed_by: parseUploadedBy(value.reviewed_by), rejection_reason: asString(value.rejection_reason) ?? '' };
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
  if (params.management) search.set('management', params.management);
  if (params.editorial_status) search.set('editorial_status', params.editorial_status);
  if (params.review_status) search.set('review_status', params.review_status);
  if (params.language) search.set('language', params.language);
  if (params.primary_category) search.set('primary_category', params.primary_category);
  if (params.creator) search.set('creator', params.creator);
  if (params.q) search.set('q', params.q);
  if (params.task_type) search.set('task_type', params.task_type);
  if (params.page != null) search.set('page', String(params.page));
  if (params.page_size != null) search.set('page_size', String(params.page_size));
  const query = search.toString();
  return query ? `?${query}` : '';
}

export function parseContentReviewApiFailure(error: unknown): ContentReviewApiFailure {
  if (error instanceof StudioApiError) {
    const body = isRecord(error.body) ? error.body : null;
    const nestedDetails = body && isRecord(body.details) ? body.details : null;
    const issues = parseIssues(body?.issues ?? nestedDetails?.issues);
    const readinessSource = body?.readiness ?? nestedDetails?.readiness;
    return {
      detail:
        (body && (asString(body.error) || asString(body.detail) || asString(body.message))) ||
        error.message,
      code: body ? asString(body.code) : null,
      field: body ? asString(body.field) ?? asString(nestedDetails?.field) : null,
      status: error.status,
      details: nestedDetails ?? body,
      issues,
      readiness: isRecord(readinessSource) ? parseContentReviewReadiness(readinessSource) : null,
      body,
    };
  }
  if (error instanceof Error) {
    return {
      detail: error.message,
      code: null,
      field: null,
      status: null,
      details: null,
      issues: [],
      readiness: null,
      body: null,
    };
  }
  return {
    detail: 'Something went wrong.',
    code: null,
    field: null,
    status: null,
    details: null,
    issues: [],
    readiness: null,
    body: null,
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
        editorial_status: asString(filters.editorial_status),
        management: asString(filters.management),
        language: asString(filters.language),
        primary_category: asString(filters.primary_category),
        creator: asString(filters.creator),
        q: asString(filters.q),
      },
      results: resultsRaw
        .map(parseContentReviewQueueItem)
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
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function approveContentReviewMediaReplacement(
  id: number | string,
  revisionId: number,
  body: { generation: string; confirm_flow_metadata?: true; confirmed_flow_metadata?: Record<string, unknown> },
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/media-replacements/${revisionId}/approve/`,
      { method: 'POST', token: authToken, body },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function rejectContentReviewMediaReplacement(
  id: number | string,
  revisionId: number,
  body: { generation: string; rejection_reason: string },
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/media-replacements/${revisionId}/reject/`,
      { method: 'POST', token: authToken, body },
    );
    return parseContentReviewSessionDetail(payload, id);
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
    const readiness = parseContentReviewReadiness(readinessSource);
    const publicationSource = isRecord(payload.publication)
      ? payload.publication
      : isRecord(readinessSource) && isRecord(readinessSource.publication)
        ? readinessSource.publication
        : null;
    return {
      id: asNumber(payload.id) ?? Number(id),
      session_id: asString(payload.session_id) ?? String(id),
      permissions: parseContentReviewPermissions(payload.permissions),
      readiness,
      publication: publicationSource
        ? parseContentReviewPublicationContract(publicationSource)
        : readiness.publication ?? null,
    };
  });
}

export function buildContentReviewPublishBody(tokens: {
  expected_updated_at: string;
  expected_catalog_revision: number;
}): ContentReviewPublishBody {
  return {
    expected_updated_at: tokens.expected_updated_at,
    expected_catalog_revision: tokens.expected_catalog_revision,
    content_review_confirmed: true,
  };
}

export async function publishContentReviewSession(
  id: number | string,
  body: ContentReviewPublishBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/publish/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function approveContentReviewSession(
  id: number | string,
  body: ContentReviewConcurrencyBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/approve/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function takeContentReviewSessionOffline(
  id: number | string,
  body: ContentReviewConcurrencyBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/offline/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function restoreContentReviewSession(
  id: number | string,
  body: ContentReviewPublishBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/restore/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function startContentReviewSession(
  id: number | string,
  body: ContentReviewStartReviewBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/start-review/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function requestContentReviewChanges(
  id: number | string,
  body: ContentReviewRequestChangesBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/request-changes/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export async function rejectContentReviewSession(
  id: number | string,
  body: ContentReviewRejectBody,
  token: string | null | undefined,
): Promise<ContentReviewSessionDetail> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/reject/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    return parseContentReviewSessionDetail(payload, id);
  });
}

export function parseContentReviewNotesResponse(
  payload: Record<string, unknown>,
  id: number | string,
): ContentReviewNotesResponse {
  const notesRaw = Array.isArray(payload.notes) ? payload.notes : [];
  return {
    id: asNumber(payload.id) ?? Number(id),
    session_id: asString(payload.session_id) ?? String(id),
    notes: notesRaw
      .map(parseContentReviewEditorialNote)
      .filter((note): note is ContentReviewEditorialNote => note != null),
  };
}

export function parseContentReviewHistoryResponse(
  payload: Record<string, unknown>,
  id: number | string,
): ContentReviewHistoryResponse {
  const historyRaw = Array.isArray(payload.history) ? payload.history : [];
  const mediaRaw = Array.isArray(payload.media_replacements) ? payload.media_replacements : [];
  return {
    id: asNumber(payload.id) ?? Number(id),
    session_id: asString(payload.session_id) ?? String(id),
    editorial: parseContentReviewEditorialSummary(payload.editorial),
    history: historyRaw
      .map(parseContentReviewHistoryEvent)
      .filter((event): event is ContentReviewHistoryEvent => event != null),
    media_replacements: mediaRaw.filter(isRecord).map((row) => ({ revision_id: asNumber(row.revision_id) ?? 0, generation: asString(row.generation) ?? '', media_role: asString(row.media_role) ?? '', status: asString(row.status) ?? '', submitted_at: asString(row.submitted_at), submitted_by: parseUploadedBy(row.submitted_by), ready_at: asString(row.ready_at), reviewed_at: asString(row.reviewed_at), reviewed_by: parseUploadedBy(row.reviewed_by), rejection_reason: asString(row.rejection_reason) ?? '', self_approval: row.self_approval === true })),
  };
}

export async function fetchContentReviewNotes(
  id: number | string,
  token: string | null | undefined,
): Promise<ContentReviewNotesResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/notes/`,
      { token: authToken },
    );
    return parseContentReviewNotesResponse(payload, id);
  });
}

export async function appendContentReviewNote(
  id: number | string,
  body: { body: string },
  token: string | null | undefined,
): Promise<ContentReviewEditorialNote> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/notes/`,
      {
        method: 'POST',
        token: authToken,
        body,
      },
    );
    const created = parseContentReviewEditorialNote(payload);
    if (!created) {
      throw new StudioApiError('Note could not be saved.', 500, payload);
    }
    return created;
  });
}

export async function fetchContentReviewHistory(
  id: number | string,
  token: string | null | undefined,
): Promise<ContentReviewHistoryResponse> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<Record<string, unknown>>(
      `${BASE}/guided-sessions/${id}/history/`,
      { token: authToken },
    );
    return parseContentReviewHistoryResponse(payload, id);
  });
}

export function parseContentReviewSessionDetail(
  payload: Record<string, unknown>,
  id: number | string,
): ContentReviewSessionDetail {
  const editorial = isRecord(payload.editorial_metadata) ? payload.editorial_metadata : {};
  const taxonomy = isRecord(payload.taxonomy) ? payload.taxonomy : {};
  const publication = isRecord(payload.publication) ? payload.publication : {};
  const scope = isRecord(payload.review_scope) ? payload.review_scope : {};
  return {
    id: asNumber(payload.id) ?? Number(id),
    session_id: asString(payload.session_id) ?? String(id),
    review_status: asString(payload.review_status) ?? 'pending_review',
    editorial_status: asString(payload.editorial_status) ?? asString(
      isRecord(payload.editorial) ? payload.editorial.editorial_status : null,
    ),
    editorial: overlayEditorialPermittedActions(
      parseContentReviewEditorialSummary(payload.editorial),
      payload.permitted_actions,
    ),
    permissions: parseContentReviewPermissions(payload.permissions),
    creator: parseCreator(payload.creator),
    instructor_summary: parseInstructorSummary(payload.instructor_summary),
    uploaded_by: parseUploadedBy(payload.uploaded_by),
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
    media_replacement: parseMediaReplacement(payload.media_replacement),
    safety: parseContentReviewSafety(payload.safety),
    practice_flow: parsePracticeFlow(payload.practice_flow),
    publication: parseContentReviewPublication(publication),
    readiness: parseContentReviewReadiness(payload.readiness),
    review_scope: {
      kind: asString(scope.kind),
      note: asString(scope.note),
    },
  };
}
