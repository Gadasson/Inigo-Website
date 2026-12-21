export const CONTENT_REVIEW_STEPS = [
  'preview',
  'details',
  'safety',
  'practice',
  'summary',
] as const;

export type ContentReviewStepId = (typeof CONTENT_REVIEW_STEPS)[number];

const STEP_SET = new Set<string>(CONTENT_REVIEW_STEPS);

export function parseContentReviewStep(
  value: string | null | undefined,
  fallback: ContentReviewStepId = 'preview',
): ContentReviewStepId {
  if (value && STEP_SET.has(value)) return value as ContentReviewStepId;
  return fallback;
}

/** Maps readiness section keys to workspace steps. */
export function stepForReadinessSection(section: string | null | undefined): ContentReviewStepId {
  switch (section) {
    case 'content':
    case 'taxonomy':
      return 'details';
    case 'media':
      return 'preview';
    case 'safety':
      return 'safety';
    case 'practice_flow':
      return 'practice';
    case 'publication':
      return 'summary';
    default:
      return 'summary';
  }
}

export const CONTENT_REVIEW_STEP_LABEL_KEYS: Record<ContentReviewStepId, string> = {
  preview: 'steps.preview',
  details: 'steps.details',
  safety: 'steps.safety',
  practice: 'steps.practice',
  summary: 'steps.summary',
};
