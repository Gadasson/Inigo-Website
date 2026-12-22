import type {
  ContentReviewIssue,
  ContentReviewIssueSeverity,
  ContentReviewReadinessReport,
  ContentReviewSectionKey,
  ContentReviewSectionReport,
} from '@/lib/api/studioContentReview';
import { stepForReadinessSection, type ContentReviewStepId } from '@/lib/studio/contentReviewSteps';

/** Complete set of issue codes emitted by the Phase 1 readiness service. */
export const CONTENT_REVIEW_ISSUE_CODES = [
  'missing_required_fields',
  'media_required',
  'video_optimization_not_ready',
  'optimized_video_url_missing',
  'thumbnail_not_ready',
  'no_sub_categories',
  'safety_review_unconfirmed',
  'safety_profiles_missing',
  'safety_profile_not_public',
  'flow_curation_required',
  'flow_curation_invalid',
  'flow_not_suitable',
  'flow_suitable_incomplete_scoring',
  'already_live',
  'previously_published_offline',
  'still_draft',
  'not_pending_publication',
  'flow_reconfirmation_required',
] as const;

export type ContentReviewIssueCode = (typeof CONTENT_REVIEW_ISSUE_CODES)[number];

const KNOWN_ISSUE_CODES = new Set<string>(CONTENT_REVIEW_ISSUE_CODES);

export const CONTENT_REVIEW_SECTION_ORDER: ContentReviewSectionKey[] = [
  'content',
  'media',
  'taxonomy',
  'safety',
  'practice_flow',
  'publication',
];

export type ContentReviewIssueView = {
  code: string;
  severity: ContentReviewIssueSeverity;
  /** Prefer localized copy; fall back to server message. */
  messageKey: string | null;
  serverMessage: string;
  section: ContentReviewSectionKey | null;
  step: ContentReviewStepId;
  known: boolean;
};

export type ContentReviewSectionView = {
  key: ContentReviewSectionKey;
  state: string;
  issues: ContentReviewIssueView[];
};

export function isKnownContentReviewIssueCode(code: string): boolean {
  return KNOWN_ISSUE_CODES.has(code);
}

export function contentReviewIssueMessageKey(code: string): string | null {
  if (!isKnownContentReviewIssueCode(code)) return null;
  return `issues.${code}`;
}

export function toContentReviewIssueView(issue: ContentReviewIssue): ContentReviewIssueView {
  const section = issue.section ?? null;
  return {
    code: issue.code,
    severity: issue.severity || 'info',
    messageKey: contentReviewIssueMessageKey(issue.code),
    serverMessage: issue.message || '',
    section,
    step: stepForReadinessSection(section),
    known: isKnownContentReviewIssueCode(issue.code),
  };
}

function collectSectionIssues(report: ContentReviewReadinessReport): ContentReviewIssue[] {
  const fromSections: ContentReviewIssue[] = [];
  for (const key of CONTENT_REVIEW_SECTION_ORDER) {
    const section = report.sections[key];
    if (!section) continue;
    for (const issue of section.issues) {
      fromSections.push({
        ...issue,
        section: issue.section ?? key,
      });
    }
  }
  if (fromSections.length > 0) return fromSections;
  return (report.blocking_issues ?? []).map((issue) => ({
    ...issue,
    section: issue.section ?? undefined,
  }));
}

export function buildContentReviewIssueViews(
  report: ContentReviewReadinessReport | null | undefined,
): ContentReviewIssueView[] {
  if (!report) return [];
  return collectSectionIssues(report).map(toContentReviewIssueView);
}

export function buildContentReviewSectionViews(
  report: ContentReviewReadinessReport | null | undefined,
): ContentReviewSectionView[] {
  if (!report) return [];
  return CONTENT_REVIEW_SECTION_ORDER.map((key) => {
    const section: ContentReviewSectionReport | undefined = report.sections[key];
    return {
      key,
      state: section?.state ?? 'info',
      issues: (section?.issues ?? []).map((issue) =>
        toContentReviewIssueView({ ...issue, section: issue.section ?? key }),
      ),
    };
  });
}

export function issuesBySeverity(
  issues: ContentReviewIssueView[],
  severity: ContentReviewIssueSeverity,
): ContentReviewIssueView[] {
  return issues.filter((issue) => issue.severity === severity);
}

/**
 * Technical readiness alone is not human approval or publication eligibility.
 * Callers must show these as separate concepts.
 */
export function contentReviewReadinessSummary(report: ContentReviewReadinessReport | null | undefined): {
  readyToPublish: boolean;
  editorialReady: boolean | null;
  lifecycleEligible: boolean | null;
  eligibleForInitialPublication: boolean | null;
  overallState: string | null;
  blockingCount: number;
  hasRecommendations: boolean;
  hasWarnings: boolean;
} {
  const issues = buildContentReviewIssueViews(report);
  return {
    readyToPublish: report?.ready_to_publish === true,
    editorialReady: report?.editorial_ready ?? null,
    lifecycleEligible: report?.lifecycle_eligible_for_initial_publication ?? null,
    eligibleForInitialPublication: report?.eligible_for_initial_publication ?? null,
    overallState: report?.overall_state ?? null,
    blockingCount: report?.blocking_issue_count ?? issuesBySeverity(issues, 'blocking').length,
    hasRecommendations: issuesBySeverity(issues, 'recommendation').length > 0,
    hasWarnings: issuesBySeverity(issues, 'warning').length > 0,
  };
}
