import type {
  PracticeFlowDecision,
  PracticeFlowPatchBody,
  PracticeFlowSnapshot,
} from '@/lib/api/studioContentReviewEditorial';
import { canEditPracticeFlow } from '@/lib/studio/contentReviewMetadataEditor';

export const FLOW_ROLE_OPTIONS = ['opening', 'deepening', 'balancing', 'closing'] as const;
export const ENERGY_OPTIONS = ['raising', 'maintaining', 'lowering'] as const;
export const INTENSITY_OPTIONS = ['gentle', 'moderate', 'strong'] as const;

export type PracticeFlowEditorForm = {
  decision: PracticeFlowDecision | '';
  flow_roles: string[];
  energy_direction: string;
  intensity: string;
  recommended_next_categories: string[];
  avoid_after_categories: string[];
  recommended_next_session_ids: string[];
};

export function formFromPracticeFlowSnapshot(
  values: PracticeFlowSnapshot,
  decision?: PracticeFlowDecision | null,
): PracticeFlowEditorForm {
  const state = decision || values.flow_curation_state || '';
  return {
    decision: state === 'unchecked' ? '' : state,
    flow_roles: [...(values.flow_roles ?? [])],
    energy_direction: values.energy_direction ?? '',
    intensity: values.intensity ?? '',
    recommended_next_categories: [...(values.recommended_next_categories ?? [])],
    avoid_after_categories: [...(values.avoid_after_categories ?? [])],
    recommended_next_session_ids: [...(values.recommended_next_session_ids ?? [])],
  };
}

export function practiceFlowFormsEqual(
  a: PracticeFlowEditorForm,
  b: PracticeFlowEditorForm,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Suitable requires roles ≥1, energy, and intensity before persist. */
export function missingSuitableScoringFields(form: PracticeFlowEditorForm): string[] {
  if (form.decision !== 'suitable') return [];
  const missing: string[] = [];
  if (form.flow_roles.length < 1) missing.push('flow_roles');
  if (!form.energy_direction.trim()) missing.push('energy_direction');
  if (!form.intensity.trim()) missing.push('intensity');
  return missing;
}

export function canPersistPracticeFlowDecision(form: PracticeFlowEditorForm): boolean {
  if (!form.decision || form.decision === 'unchecked') return false;
  if (form.decision === 'suitable') return missingSuitableScoringFields(form).length === 0;
  return form.decision === 'not_suitable';
}

/**
 * Build PATCH for changed flow fields. Never includes flow_eligible.
 * Omitted unchanged scoring/recommendations are left out so the server merges.
 */
export function buildPracticeFlowPatch(
  baseline: PracticeFlowEditorForm,
  current: PracticeFlowEditorForm,
  expectedUpdatedAt: string,
): PracticeFlowPatchBody | null {
  if (!current.decision) return null;

  const missing = missingSuitableScoringFields(current);
  if (missing.length > 0) return null;

  const patch: PracticeFlowPatchBody = {
    expected_updated_at: expectedUpdatedAt,
    flow_curation_state: current.decision,
  };

  let changed = baseline.decision !== current.decision;

  if (current.decision === 'suitable') {
    if (
      JSON.stringify(baseline.flow_roles) !== JSON.stringify(current.flow_roles) ||
      baseline.decision !== 'suitable'
    ) {
      patch.flow_roles = [...current.flow_roles];
      changed = true;
    }
    if (baseline.energy_direction !== current.energy_direction || baseline.decision !== 'suitable') {
      patch.energy_direction = current.energy_direction;
      changed = true;
    }
    if (baseline.intensity !== current.intensity || baseline.decision !== 'suitable') {
      patch.intensity = current.intensity;
      changed = true;
    }
  }

  if (
    JSON.stringify(baseline.recommended_next_categories) !==
    JSON.stringify(current.recommended_next_categories)
  ) {
    patch.recommended_next_categories = [...current.recommended_next_categories];
    changed = true;
  }
  if (
    JSON.stringify(baseline.avoid_after_categories) !==
    JSON.stringify(current.avoid_after_categories)
  ) {
    patch.avoid_after_categories = [...current.avoid_after_categories];
    changed = true;
  }
  if (
    JSON.stringify(baseline.recommended_next_session_ids) !==
    JSON.stringify(current.recommended_next_session_ids)
  ) {
    patch.recommended_next_session_ids = [...current.recommended_next_session_ids];
    changed = true;
  }

  // Decision-only change (e.g. not_suitable) still needs a PATCH.
  if (!changed && baseline.decision === current.decision) return null;
  return patch;
}

/**
 * Explicit reconfirmation of existing valid Flow choices.
 * Sends the current decision, scoring, and flow_reconfirmed: true even when
 * nothing changed. Ordinary saves must not use this builder.
 */
export function buildPracticeFlowReconfirmationPatch(
  current: PracticeFlowEditorForm,
  expectedUpdatedAt: string,
): PracticeFlowPatchBody | null {
  if (!canPersistPracticeFlowDecision(current)) return null;
  if (current.decision !== 'suitable' && current.decision !== 'not_suitable') {
    return null;
  }
  const patch: PracticeFlowPatchBody = {
    expected_updated_at: expectedUpdatedAt,
    flow_curation_state: current.decision,
    flow_reconfirmed: true,
  };
  if (current.decision === 'suitable') {
    patch.flow_roles = [...current.flow_roles];
    patch.energy_direction = current.energy_direction;
    patch.intensity = current.intensity;
  }
  patch.recommended_next_categories = [...current.recommended_next_categories];
  patch.avoid_after_categories = [...current.avoid_after_categories];
  patch.recommended_next_session_ids = [...current.recommended_next_session_ids];
  return patch;
}

export function practiceFlowSaveBlockedByReconfirmation(options: {
  reconfirmationRequired: boolean;
  scoringChanged: boolean;
  recommendationOnlyChange: boolean;
}): boolean {
  if (!options.reconfirmationRequired) return false;
  if (options.scoringChanged) return false;
  return options.recommendationOnlyChange || !options.scoringChanged;
}

export function practiceFlowScoringChanged(
  baseline: PracticeFlowEditorForm,
  current: PracticeFlowEditorForm,
): boolean {
  return (
    baseline.decision !== current.decision ||
    JSON.stringify(baseline.flow_roles) !== JSON.stringify(current.flow_roles) ||
    baseline.energy_direction !== current.energy_direction ||
    baseline.intensity !== current.intensity
  );
}

export function toggleOrderedId(ids: string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id);
  return [...ids, id];
}

export function reorderSessionIds(ids: string[], fromIndex: number, toIndex: number): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= ids.length ||
    toIndex >= ids.length ||
    fromIndex === toIndex
  ) {
    return [...ids];
  }
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export { canEditPracticeFlow };
