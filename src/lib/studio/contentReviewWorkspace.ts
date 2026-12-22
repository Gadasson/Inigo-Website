/**
 * Pure helpers for Content Review workspace integration:
 * shared dirty state, session concurrency sync, and leave guards.
 */

import { isSafetyAssignmentSelectionDirty } from '@/lib/studio/safetyProfileEditor';

export type ContentReviewDirtyFlags = {
  details?: boolean;
  practice?: boolean;
  safety?: boolean;
};

export { isSafetyAssignmentSelectionDirty as isSafetyAssignmentDirty };

/** True when any mounted editor reports unsaved local work. */
export function isContentReviewWorkspaceDirty(flags: ContentReviewDirtyFlags): boolean {
  return Boolean(flags.details || flags.practice || flags.safety);
}

export function shouldPreserveLocalEditorialForms(options: ContentReviewDirtyFlags): boolean {
  return isContentReviewWorkspaceDirty(options);
}

/**
 * Extract the shared session concurrency token from a safety mutation /
 * GET response. Never treat catalog_revision or draft-version timestamps
 * as the session token.
 */
export function sessionConcurrencyTokenFromSafety(payload: {
  concurrency?: { expected_updated_at?: string | null } | null;
  updated_at?: string | null;
  catalog_revision?: number | null;
}): string | null {
  const fromConcurrency = payload.concurrency?.expected_updated_at?.trim();
  if (fromConcurrency) return fromConcurrency;
  const fromUpdated = payload.updated_at?.trim();
  return fromUpdated || null;
}

/**
 * Apply a newer session concurrency token without inventing one from
 * catalog revision or clearing a known-good token when the payload omits it.
 */
export function nextSessionConcurrencyToken(
  current: string,
  next: string | null | undefined,
): string {
  const trimmed = next?.trim();
  if (!trimmed) return current;
  return trimmed;
}

/** Combined safety-step dirty: assignments, editor edits, or an open profile editor. */
export function isSafetyStepDirty(options: {
  assignmentDirty: boolean;
  editorDirty: boolean;
  editorOpen?: boolean;
}): boolean {
  return options.assignmentDirty || options.editorDirty || options.editorOpen === true;
}
