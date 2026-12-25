/**
 * Merge an authoritative Practice Flow GET/PATCH response onto the
 * existing Content Review session detail without dropping detail-only
 * publication fields or inferring eligibility from missing data.
 */

import type {
  ContentReviewPermissions,
  ContentReviewPublication,
  ContentReviewPublicationContract,
  ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import type { PracticeFlowResponse } from '@/lib/api/studioContentReviewEditorial';
import {
  hasPhase4APublicationContract,
  publicationTokens,
} from '@/lib/studio/contentReviewPublication';

export type PracticeFlowSaveFollowUp = {
  patch: number;
  sessionDetailGet: number;
  readinessGet: number;
};

function isNonEmptyToken(value: string | null | undefined): value is string {
  return Boolean(value?.trim());
}

function readinessIsFullReport(payload: PracticeFlowResponse): boolean {
  return (
    typeof payload.readiness.overall_state === 'string' &&
    payload.readiness.overall_state.trim().length > 0 &&
    (hasPhase4APublicationContract(payload.readiness.publication ?? null) ||
      hasPhase4APublicationContract(payload.publication))
  );
}

/** True when GET/PATCH carries the committed workspace contract. */
export function practiceFlowResponseIsAuthoritative(
  payload: PracticeFlowResponse | null | undefined,
): boolean {
  if (!payload) return false;
  const editorialStatus =
    payload.editorial_status?.trim() || payload.editorial?.editorial_status?.trim() || '';
  return (
    payload.editorial != null &&
    editorialStatus.length > 0 &&
    payload.permitted_actions != null &&
    payload.publication != null &&
    hasPhase4APublicationContract(payload.publication) &&
    publicationTokens(payload.publication) != null &&
    isNonEmptyToken(payload.concurrency.expected_updated_at) &&
    readinessIsFullReport(payload)
  );
}

export function practiceFlowSaveFollowUp(
  payload: PracticeFlowResponse | null | undefined,
): PracticeFlowSaveFollowUp {
  return {
    patch: 1,
    sessionDetailGet: practiceFlowResponseIsAuthoritative(payload) ? 0 : 1,
    readinessGet: 0,
  };
}

export function shouldApplyWorkspaceRefresh(
  issuedAt: number,
  currentGeneration: number,
): boolean {
  return issuedAt === currentGeneration;
}

function mergePermissions(
  current: ContentReviewPermissions,
  payload: PracticeFlowResponse,
): ContentReviewPermissions {
  const next = {
    ...payload.permissions,
    permitted_actions: {
      ...current.permitted_actions,
      ...payload.permissions.permitted_actions,
    },
  };
  if (!payload.permitted_actions) return next;
  return {
    ...next,
    permitted_actions: {
      ...next.permitted_actions,
      start_review: payload.permitted_actions.start_review,
      request_changes: payload.permitted_actions.request_changes,
      reject: payload.permitted_actions.reject,
      publish: payload.permitted_actions.publish,
      add_note: payload.permitted_actions.add_note,
      edit_editorial_metadata: payload.permitted_actions.edit_editorial_metadata,
      edit_practice_flow:
        payload.permitted_actions.edit_practice_flow ?? next.permitted_actions.edit_practice_flow,
      assign_safety_profiles:
        payload.permitted_actions.assign_safety_profiles ??
        next.permitted_actions.assign_safety_profiles,
      confirm_safety_review:
        payload.permitted_actions.confirm_safety_review ??
        next.permitted_actions.confirm_safety_review,
    },
  };
}

function mergeEditorialActions(
  editorial: ContentReviewSessionDetail['editorial'],
  payload: PracticeFlowResponse,
): ContentReviewSessionDetail['editorial'] {
  if (!editorial || !payload.permitted_actions) return editorial;
  return {
    ...editorial,
    permitted_actions: {
      ...editorial.permitted_actions,
      start_review: payload.permitted_actions.start_review,
      request_changes: payload.permitted_actions.request_changes,
      reject: payload.permitted_actions.reject,
      publish: payload.permitted_actions.publish,
      add_note: payload.permitted_actions.add_note,
      edit_editorial_metadata: payload.permitted_actions.edit_editorial_metadata,
      edit_practice_flow:
        payload.permitted_actions.edit_practice_flow ?? editorial.permitted_actions.edit_practice_flow,
      assign_safety_profiles:
        payload.permitted_actions.assign_safety_profiles ??
        editorial.permitted_actions.assign_safety_profiles,
      confirm_safety_review:
        payload.permitted_actions.confirm_safety_review ??
        editorial.permitted_actions.confirm_safety_review,
      post_publication_editorial_edit:
        payload.permitted_actions.post_publication_editorial_edit ??
        editorial.permitted_actions.post_publication_editorial_edit,
      restore_to_app:
        payload.permitted_actions.restore_to_app ?? editorial.permitted_actions.restore_to_app,
      approve: payload.permitted_actions.approve ?? editorial.permitted_actions.approve,
      approve_and_publish:
        payload.permitted_actions.approve_and_publish ??
        editorial.permitted_actions.approve_and_publish,
      publish_approved:
        payload.permitted_actions.publish_approved ?? editorial.permitted_actions.publish_approved,
      take_offline:
        payload.permitted_actions.take_offline ?? editorial.permitted_actions.take_offline,
      restore: payload.permitted_actions.restore ?? editorial.permitted_actions.restore,
    },
    approval_current:
      payload.editorial?.approval_current ?? editorial.approval_current,
  };
}

/**
 * Overlay the publication contract onto existing detail publication fields.
 * Detail-only keys such as is_available and published_at stay in place.
 */
export function mergePracticeFlowPublication(
  current: ContentReviewPublication,
  contract: ContentReviewPublicationContract,
  sessionToken?: string | null,
): ContentReviewPublication {
  return {
    ...current,
    ...contract,
    status: current.status,
    is_available: current.is_available,
    published_at: current.published_at,
    created_at: current.created_at,
    review_status: current.review_status,
    updated_at:
      contract.concurrency?.expected_updated_at?.trim() ||
      sessionToken?.trim() ||
      current.updated_at,
  };
}

export function mergePracticeFlowSavedDetail(
  current: ContentReviewSessionDetail,
  payload: PracticeFlowResponse,
): ContentReviewSessionDetail {
  const authoritative = practiceFlowResponseIsAuthoritative(payload);
  const sessionToken =
    payload.publication?.concurrency?.expected_updated_at?.trim() ||
    payload.concurrency.expected_updated_at;
  const nextEditorial = payload.editorial ?? current.editorial;
  const nextEditorialStatus =
    payload.editorial_status ??
    payload.editorial?.editorial_status ??
    current.editorial_status;

  const next: ContentReviewSessionDetail = {
    ...current,
    review_status: payload.review_status || current.review_status,
    editorial_status: nextEditorialStatus,
    editorial: mergeEditorialActions(nextEditorial, payload),
    permissions: mergePermissions(current.permissions, payload),
    practice_flow: {
      ...current.practice_flow,
      flow_curation_state: payload.values.flow_curation_state,
      flow_eligible: payload.values.flow_eligible,
      flow_roles: payload.values.flow_roles,
      energy_direction: payload.values.energy_direction,
      intensity: payload.values.intensity,
      recommended_next_categories: payload.values.recommended_next_categories,
      avoid_after_categories: payload.values.avoid_after_categories,
      recommended_next_session_ids: payload.values.recommended_next_session_ids,
    },
    publication: {
      ...current.publication,
      updated_at: sessionToken || current.publication.updated_at,
    },
  };

  // Legacy or incomplete responses must not invent publication eligibility.
  if (!authoritative) {
    return next;
  }

  next.readiness = payload.readiness;
  next.publication = mergePracticeFlowPublication(
    current.publication,
    payload.publication as ContentReviewPublicationContract,
    sessionToken,
  );
  return next;
}
