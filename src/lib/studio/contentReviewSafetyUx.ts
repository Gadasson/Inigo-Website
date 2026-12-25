import type { ContentReviewSafetyAssignment } from '@/lib/api/studioContentReview';
import { assignmentTitle } from '@/lib/studio/safetyProfileEditor';

export type SafetyAssignmentApproval = 'approved' | 'unapproved' | 'unknown';

export type SafetyStepUxState =
  | 'lifecycle_blocked'
  | 'loading'
  | 'unknown_approval'
  | 'no_assignment'
  | 'unsaved_changes'
  | 'invalid_assignment'
  | 'awaiting_confirmation'
  | 'complete';

export function safetyAssignmentApproval(
  value: boolean | null | undefined,
): SafetyAssignmentApproval {
  if (value === true) return 'approved';
  if (value === false) return 'unapproved';
  return 'unknown';
}

export function assignmentHasHumanReadableTitle(
  assignment: Pick<ContentReviewSafetyAssignment, 'approved_title_en' | 'approved_title_he'>,
  locale: 'he' | 'en',
): boolean {
  return assignmentTitle(assignment, locale).length > 0;
}

export function assignmentNeedsAuthoritativeRefresh(
  assignment: ContentReviewSafetyAssignment,
  locale: 'he' | 'en',
): boolean {
  return (
    safetyAssignmentApproval(assignment.has_public_approved_version) === 'unknown' ||
    !assignmentHasHumanReadableTitle(assignment, locale)
  );
}

export function assignmentsNeedAuthoritativeRefresh(
  assignments: readonly ContentReviewSafetyAssignment[],
  locale: 'he' | 'en',
): boolean {
  return assignments.some((assignment) => assignmentNeedsAuthoritativeRefresh(assignment, locale));
}

export function selectedAssignmentsApproval(
  assignments: readonly ContentReviewSafetyAssignment[],
): SafetyAssignmentApproval {
  if (assignments.length === 0) return 'unknown';
  if (assignments.some((item) => safetyAssignmentApproval(item.has_public_approved_version) === 'unapproved')) {
    return 'unapproved';
  }
  if (assignments.some((item) => safetyAssignmentApproval(item.has_public_approved_version) === 'unknown')) {
    return 'unknown';
  }
  return 'approved';
}

export function safetyReviewIsConfirmed(state: string | null | undefined): boolean {
  return state === 'reviewed' || state === 'confirmed';
}

export function safetyStepUxState(options: {
  pendingOnly: boolean;
  resolving: boolean;
  resolveFailed: boolean;
  selectedCount: number;
  dirty: boolean;
  safetyState: string | null;
  approval: SafetyAssignmentApproval;
}): SafetyStepUxState {
  if (!options.pendingOnly) return 'lifecycle_blocked';
  if (options.resolving) return 'loading';
  if (options.selectedCount === 0) return 'no_assignment';
  if (options.dirty) return 'unsaved_changes';
  if (options.resolveFailed || options.approval === 'unknown') return 'unknown_approval';
  if (options.approval === 'unapproved') return 'invalid_assignment';
  if (!safetyReviewIsConfirmed(options.safetyState)) return 'awaiting_confirmation';
  return 'complete';
}

export function safetyAssignmentsArePublishable(
  assignments: readonly ContentReviewSafetyAssignment[],
): boolean {
  return (
    assignments.length > 0 &&
    assignments.every((item) => item.has_public_approved_version === true)
  );
}

export function mergeAssignmentTitles(
  assignment: ContentReviewSafetyAssignment,
  titles: { title_en?: string | null; title_he?: string | null } | null | undefined,
): ContentReviewSafetyAssignment {
  if (!titles) return assignment;
  return {
    ...assignment,
    approved_title_en: assignment.approved_title_en?.trim() || titles.title_en?.trim() || null,
    approved_title_he: assignment.approved_title_he?.trim() || titles.title_he?.trim() || null,
  };
}
