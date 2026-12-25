/**
 * Phase 4A publication helpers.
 * Publication eligibility comes only from the server publication contract.
 * Phase 1 readiness booleans are never used as a publish gate.
 */

import type {
  ContentReviewIssue,
  ContentReviewPermissions,
  ContentReviewPublication,
  ContentReviewPublicationBlockingReason,
  ContentReviewPublicationContract,
  ContentReviewReadinessReport,
  ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import { emptyPublicationContract } from '@/lib/api/studioContentReview';
import { stepForReadinessSection, type ContentReviewStepId } from '@/lib/studio/contentReviewSteps';

export const CONTENT_REVIEW_PUBLICATION_ERROR_CODES = [
  'confirmation_required',
  'validation_failed',
  'publication_prerequisites_missing',
  'flow_decision_invalid',
  'safety_review_incomplete',
  'permission_denied',
  'not_found',
  'lifecycle_not_eligible',
  'lifecycle_ambiguous',
  'already_published',
  'stale_session_revision',
  'safety_guidance_changed',
  'approval_required',
  'approval_stale',
  'not_previously_published',
  'flow_reconfirmation_required',
  'safety_reconfirmation_required',
] as const;

export type ContentReviewPublicationErrorCode =
  (typeof CONTENT_REVIEW_PUBLICATION_ERROR_CODES)[number];

const ERROR_CODE_SET = new Set<string>(CONTENT_REVIEW_PUBLICATION_ERROR_CODES);

export const CONTENT_REVIEW_PUBLICATION_BLOCKER_CODES = [
  'permission_denied',
  'lifecycle_not_eligible',
  'lifecycle_ambiguous',
  'already_published',
  'missing_required_fields',
  'media_required',
  'video_optimization_not_ready',
  'optimized_video_url_missing',
  'thumbnail_not_ready',
  'safety_review_unconfirmed',
  'safety_profiles_missing',
  'safety_profile_not_public',
  'flow_curation_required',
  'flow_curation_invalid',
  'flow_suitable_incomplete_scoring',
  'already_live',
  'previously_published_offline',
  'still_draft',
  'not_pending_publication',
  'flow_reconfirmation_required',
  'approval_required',
  'approval_stale',
] as const;

export type ContentReviewUnsavedSection = 'details' | 'practice' | 'safety';

export type ContentReviewPublicationWorkspaceState = {
  dirtyDetails: boolean;
  dirtyPractice: boolean;
  dirtySafety: boolean;
  savingDetails: boolean;
  savingPractice: boolean;
  savingSafety: boolean;
  conflictDetails: boolean;
  conflictPractice: boolean;
  conflictSafety: boolean;
  safetyEditorOpen?: boolean;
  publicationStatePending?: boolean;
};

export type ContentReviewPublicationTokens = {
  expected_updated_at: string;
  expected_catalog_revision: number;
};

export type ContentReviewPublishGate = {
  supported: boolean;
  canPublishNow: boolean;
  permitted: boolean;
  confirmed: boolean;
  tokensPresent: boolean;
  unresolvedWork: boolean;
  publishing: boolean;
  enabled: boolean;
};

export function isKnownPublicationErrorCode(
  code: string | null | undefined,
): code is ContentReviewPublicationErrorCode {
  return Boolean(code && ERROR_CODE_SET.has(code));
}

export function hasPhase4APublicationContract(
  contract: ContentReviewPublicationContract | ContentReviewPublication | null | undefined,
): boolean {
  if (!contract) return false;
  return (
    typeof contract.can_publish_now === 'boolean' &&
    typeof contract.technically_ready === 'boolean' &&
    typeof contract.lifecycle_eligible === 'boolean' &&
    typeof contract.permitted === 'boolean'
  );
}

export function publicationContractFromDetail(
  detail: ContentReviewSessionDetail | null | undefined,
): ContentReviewPublicationContract {
  if (!detail) return emptyPublicationContract();
  if (hasPhase4APublicationContract(detail.publication)) {
    return detail.publication;
  }
  if (hasPhase4APublicationContract(detail.readiness.publication ?? null)) {
    return detail.readiness.publication as ContentReviewPublicationContract;
  }
  return detail.publication;
}

export function publicationTokens(
  contract: ContentReviewPublicationContract | null | undefined,
): ContentReviewPublicationTokens | null {
  const updatedAt = contract?.concurrency?.expected_updated_at?.trim() ?? '';
  const revision = contract?.concurrency?.expected_catalog_revision;
  if (!updatedAt || typeof revision !== 'number' || !Number.isInteger(revision)) {
    return null;
  }
  return {
    expected_updated_at: updatedAt,
    expected_catalog_revision: revision,
  };
}

export function canPublishFromPermissions(
  permissions: ContentReviewPermissions | null | undefined,
  contract: ContentReviewPublicationContract | null | undefined,
  editorial?: {
    permitted_actions?: {
      publish?: boolean;
      approve_and_publish?: boolean;
      publish_approved?: boolean;
    };
    approval_current?: boolean | null;
  } | null,
): boolean {
  if (contract?.permitted !== true) return false;
  const lifecycleAware =
    typeof editorial?.approval_current === 'boolean' ||
    typeof editorial?.permitted_actions?.approve_and_publish === 'boolean' ||
    typeof editorial?.permitted_actions?.publish_approved === 'boolean';
  if (lifecycleAware) {
    return (
      editorial?.permitted_actions?.publish === true ||
      editorial?.permitted_actions?.approve_and_publish === true ||
      editorial?.permitted_actions?.publish_approved === true
    );
  }
  return (
    permissions?.can_publish === true && permissions.permitted_actions.publish === true
  );
}

export function unsavedPublicationSections(
  state: ContentReviewPublicationWorkspaceState,
): ContentReviewUnsavedSection[] {
  const sections: ContentReviewUnsavedSection[] = [];
  if (state.dirtyDetails || state.savingDetails || state.conflictDetails) {
    sections.push('details');
  }
  if (state.dirtyPractice || state.savingPractice || state.conflictPractice) {
    sections.push('practice');
  }
  if (
    state.dirtySafety ||
    state.savingSafety ||
    state.conflictSafety ||
    state.safetyEditorOpen
  ) {
    sections.push('safety');
  }
  return sections;
}

export function hasUnresolvedPublicationWork(
  state: ContentReviewPublicationWorkspaceState,
): boolean {
  return unsavedPublicationSections(state).length > 0;
}

export function buildPublishGate(options: {
  contract: ContentReviewPublicationContract | null | undefined;
  permissions: ContentReviewPermissions | null | undefined;
  editorial?: {
    permitted_actions?: {
      publish?: boolean;
      approve_and_publish?: boolean;
      publish_approved?: boolean;
    };
    approval_current?: boolean | null;
  } | null;
  confirmed: boolean;
  workspace: ContentReviewPublicationWorkspaceState;
  publishing: boolean;
}): ContentReviewPublishGate {
  const supported = hasPhase4APublicationContract(options.contract);
  const canPublishNow = options.contract?.can_publish_now === true;
  const permitted = canPublishFromPermissions(
    options.permissions,
    options.contract,
    options.editorial,
  );
  const tokensPresent = publicationTokens(options.contract) != null;
  const unresolvedWork = hasUnresolvedPublicationWork(options.workspace);
  const statePending = options.workspace.publicationStatePending === true;
  const enabled =
    supported &&
    canPublishNow &&
    permitted &&
    options.confirmed === true &&
    tokensPresent &&
    !unresolvedWork &&
    !statePending &&
    !options.publishing;
  return {
    supported,
    canPublishNow,
    permitted,
    confirmed: options.confirmed === true,
    tokensPresent,
    unresolvedWork,
    publishing: options.publishing,
    enabled,
  };
}

export function publicationFingerprint(options: {
  sessionId: number | string;
  contract: ContentReviewPublicationContract | null | undefined;
  detail: ContentReviewSessionDetail | null | undefined;
}): string {
  const detail = options.detail;
  const contract = options.contract;
  return JSON.stringify({
    sessionId: String(options.sessionId),
    updatedAt: contract?.concurrency?.expected_updated_at ?? detail?.publication.updated_at ?? '',
    catalogRevision:
      contract?.concurrency?.expected_catalog_revision ??
      detail?.safety.catalog_revision ??
      null,
    title: detail?.creator_metadata.title ?? null,
    description: detail?.creator_metadata.description ?? null,
    language: detail?.creator_metadata.language ?? null,
    duration: detail?.creator_metadata.duration_seconds ?? null,
    taxonomy: detail?.taxonomy ?? null,
    safetyState: detail?.safety.safety_review_state ?? null,
    assignments: (detail?.safety.assignments ?? []).map((item) => item.profile_id),
    flow: detail?.practice_flow ?? null,
    canPublishNow: contract?.can_publish_now ?? null,
    editorialStatus: detail?.editorial_status ?? detail?.editorial?.editorial_status ?? null,
    reviewRound: detail?.editorial?.review_round ?? null,
    flowReconfirmation: detail?.editorial?.flow_reconfirmation_required === true,
  });
}

export function isSuccessfulPublication(detail: ContentReviewSessionDetail): boolean {
  return (
    detail.review_status === 'live' &&
    detail.publication.is_available === true &&
    Boolean(detail.publication.published_at)
  );
}

export function isAlreadyLiveSession(detail: ContentReviewSessionDetail): boolean {
  return (
    detail.review_status === 'live' ||
    detail.publication.is_available === true ||
    detail.publication.blocking_reasons.some((reason) => reason.code === 'already_published')
  );
}

export function isLifecycleAmbiguous(
  contract: ContentReviewPublicationContract | null | undefined,
): boolean {
  return Boolean(
    contract?.blocking_reasons.some((reason) => reason.code === 'lifecycle_ambiguous'),
  );
}

export function blockingPublicationReasons(
  contract: ContentReviewPublicationContract | null | undefined,
): ContentReviewPublicationBlockingReason[] {
  return (contract?.blocking_reasons ?? []).filter(
    (reason) => reason.severity === 'blocking' || !reason.severity,
  );
}

export function recommendationIssues(
  readiness: ContentReviewReadinessReport | null | undefined,
): ContentReviewIssue[] {
  const issues: ContentReviewIssue[] = [];
  for (const section of Object.values(readiness?.sections ?? {})) {
    for (const issue of section?.issues ?? []) {
      if (issue.severity === 'recommendation' || issue.severity === 'warning') {
        issues.push(issue);
      }
    }
  }
  return issues;
}

export function informationalIssues(
  readiness: ContentReviewReadinessReport | null | undefined,
): ContentReviewIssue[] {
  const issues: ContentReviewIssue[] = [];
  for (const section of Object.values(readiness?.sections ?? {})) {
    for (const issue of section?.issues ?? []) {
      if (issue.severity === 'info') issues.push(issue);
    }
  }
  return issues;
}

export function publicationBlockerMessageKey(code: string): string | null {
  if (
    (CONTENT_REVIEW_PUBLICATION_BLOCKER_CODES as readonly string[]).includes(code) ||
    code === 'no_sub_categories'
  ) {
    return `publication.blockers.${code}`;
  }
  return null;
}

export function publicationErrorMessageKey(code: string | null | undefined): string {
  if (isKnownPublicationErrorCode(code)) return `publication.errors.${code}`;
  return 'publication.errors.unknown';
}

export function stepForPublicationReason(
  reason: Pick<ContentReviewPublicationBlockingReason, 'code' | 'section'>,
): ContentReviewStepId {
  if (reason.section) return stepForReadinessSection(reason.section);
  switch (reason.code) {
    case 'missing_required_fields':
    case 'no_sub_categories':
      return 'details';
    case 'media_required':
    case 'video_optimization_not_ready':
    case 'optimized_video_url_missing':
    case 'thumbnail_not_ready':
      return 'preview';
    case 'safety_review_unconfirmed':
    case 'safety_profiles_missing':
    case 'safety_profile_not_public':
    case 'safety_guidance_changed':
    case 'safety_review_incomplete':
      return 'safety';
    case 'flow_curation_required':
    case 'flow_curation_invalid':
    case 'flow_suitable_incomplete_scoring':
    case 'flow_decision_invalid':
    case 'flow_reconfirmation_required':
      return 'practice';
    case 'approval_stale':
    case 'approval_required':
      return 'summary';
    default:
      return 'summary';
  }
}

export function unsavedSectionStep(section: ContentReviewUnsavedSection): ContentReviewStepId {
  if (section === 'details') return 'details';
  if (section === 'practice') return 'practice';
  return 'safety';
}

export function shouldResetConfirmation(options: {
  previousFingerprint: string | null;
  nextFingerprint: string;
  conflict?: boolean;
}): boolean {
  if (options.conflict) return true;
  if (!options.previousFingerprint) return false;
  return options.previousFingerprint !== options.nextFingerprint;
}

export function shouldReconcileUncertainPublish(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  if (error instanceof TypeError) return true;
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) return true;
  const status = (error as { status?: unknown }).status;
  return typeof status !== 'number';
}

export function completedRequirementKeys(detail: ContentReviewSessionDetail): string[] {
  const keys: string[] = [];
  const contract = publicationContractFromDetail(detail);
  if (detail.creator_metadata.title) keys.push('details');
  if (detail.media.has_audio || detail.media.has_video) keys.push('media');
  if (detail.taxonomy.primary_category) keys.push('classification');
  if (
    detail.safety.safety_review_state === 'reviewed' ||
    detail.safety.safety_review_state === 'confirmed'
  ) {
    keys.push('safety');
  }
  if (
    detail.practice_flow.flow_curation_state === 'suitable' ||
    detail.practice_flow.flow_curation_state === 'not_suitable'
  ) {
    keys.push('flow');
  }
  if (contract.technically_ready === true) keys.push('technical');
  if (contract.lifecycle_eligible === true) keys.push('lifecycle');
  return keys;
}
