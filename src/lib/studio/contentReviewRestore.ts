/**
 * Offline restore helpers.
 * Restore is granted only by editorial.permitted_actions.restore.
 * publication.restoration_blockers stay visible with section links.
 */

import type {
  ContentReviewRestorationBlocker,
  ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import { reviewerCanRestoreToApp } from '@/lib/studio/contentReviewLifecycle';
import {
  buildContentReviewIssueViews,
  type ContentReviewIssueView,
} from '@/lib/studio/contentReviewReadiness';
import {
  publicationContractFromDetail,
  publicationBlockerMessageKey,
  stepForPublicationReason,
  unsavedPublicationSections,
  unsavedSectionStep,
  type ContentReviewPublicationWorkspaceState,
} from '@/lib/studio/contentReviewPublication';
import { stepForReadinessSection, type ContentReviewStepId } from '@/lib/studio/contentReviewSteps';

const RESTORE_LIFECYCLE_ONLY_CODES = new Set([
  'previously_published_offline',
  'already_live',
  'already_published',
  'not_pending_publication',
  'lifecycle_not_eligible',
]);

export type RestoreToAppBlocker = {
  code: string;
  messageKey: string | null;
  serverMessage: string;
  step: ContentReviewStepId;
};

export type RestoreToAppReadiness = {
  advertised: boolean;
  enabled: boolean;
  blockers: RestoreToAppBlocker[];
  unsavedSteps: ContentReviewStepId[];
};

function issueIsRestoreBlocker(issue: ContentReviewIssueView): boolean {
  if (issue.severity !== 'blocking' && issue.severity) return false;
  return !RESTORE_LIFECYCLE_ONLY_CODES.has(issue.code);
}

export function restorationBlockerMessageKey(code: string): string {
  const publicationKey = publicationBlockerMessageKey(code);
  if (publicationKey) return publicationKey;
  switch (code) {
    case 'approval_required':
      return 'restore.blockers.approval_required';
    case 'approval_stale':
      return 'restore.blockers.approval_stale';
    case 'not_previously_published':
      return 'restore.blockers.not_previously_published';
    case 'flow_reconfirmation_required':
      return 'issues.flow_reconfirmation_required';
    case 'safety_review_incomplete':
      return 'publication.errors.safety_review_incomplete';
    case 'safety_reconfirmation_required':
      return 'lifecycle.errors.safety_reconfirmation_required';
    case 'publication_prerequisites_missing':
      return 'publication.errors.publication_prerequisites_missing';
    case 'flow_decision_invalid':
      return 'publication.errors.flow_decision_invalid';
    default:
      return `issues.${code}`;
  }
}

export function stepForRestorationBlocker(
  blocker: Pick<ContentReviewRestorationBlocker, 'code' | 'section'>,
): ContentReviewStepId {
  if (blocker.section) return stepForReadinessSection(blocker.section);
  if (blocker.code === 'approval_required' || blocker.code === 'approval_stale') {
    return 'summary';
  }
  return stepForPublicationReason({ code: blocker.code, section: blocker.section });
}

function mapServerRestorationBlockers(
  blockers: ContentReviewRestorationBlocker[] | null | undefined,
): RestoreToAppBlocker[] {
  return (blockers ?? []).map((blocker) => ({
    code: blocker.code,
    messageKey: restorationBlockerMessageKey(blocker.code),
    serverMessage: blocker.message,
    step: stepForRestorationBlocker(blocker),
  }));
}

export function restoreSectionVisible(detail: ContentReviewSessionDetail): boolean {
  if (detail.review_status === 'offline') return true;
  if (reviewerCanRestoreToApp(detail.editorial)) return true;
  const contract = publicationContractFromDetail(detail);
  return (contract.restoration_blockers?.length ?? 0) > 0;
}

export function restoreToAppReadiness(
  detail: ContentReviewSessionDetail,
  workspace: ContentReviewPublicationWorkspaceState,
): RestoreToAppReadiness {
  const advertised = reviewerCanRestoreToApp(detail.editorial);
  const contract = publicationContractFromDetail(detail);
  const serverBlockers = mapServerRestorationBlockers(contract.restoration_blockers);
  const blockers: RestoreToAppBlocker[] =
    serverBlockers.length > 0
      ? serverBlockers
      : buildContentReviewIssueViews(detail.readiness)
          .filter(issueIsRestoreBlocker)
          .map((issue) => ({
            code: issue.code,
            messageKey: issue.messageKey,
            serverMessage: issue.serverMessage,
            step: issue.step,
          }));

  if (
    detail.editorial?.flow_reconfirmation_required === true &&
    !blockers.some((item) => item.code === 'flow_reconfirmation_required')
  ) {
    blockers.push({
      code: 'flow_reconfirmation_required',
      messageKey: 'issues.flow_reconfirmation_required',
      serverMessage: '',
      step: 'practice',
    });
  }

  const unsavedSteps = unsavedPublicationSections(workspace).map(unsavedSectionStep);
  return {
    advertised,
    enabled: advertised && blockers.length === 0 && unsavedSteps.length === 0,
    blockers,
    unsavedSteps,
  };
}
