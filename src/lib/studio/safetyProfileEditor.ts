import type { ContentReviewPermissions } from '@/lib/api/studioContentReview';
import type {
  SafetyBilingualFields,
  SafetyDisplayPolicy,
  SafetyDraftWritableFields,
  SafetyProfileDetail,
  SafetyProfileSummary,
  SafetyVersionDetail,
} from '@/lib/api/studioContentReviewSafety';
import {
  canApproveSafetyProfiles,
  canConfirmSafetyReview,
  canEditSafetyDrafts,
} from '@/lib/studio/contentReviewEditor';
import type { ContentReviewStudioAccess } from '@/lib/api/studioBootstrap';

export const SAFETY_PROFILE_PAGE_SIZE = 20;
export const SAFETY_SEARCH_DEBOUNCE_MS = 300;

export const SAFETY_BILINGUAL_FIELD_KEYS = [
  'title',
  'before',
  'stop',
  'after_stop',
  'urgent_help',
] as const;

export type SafetyBilingualFieldKey = (typeof SAFETY_BILINGUAL_FIELD_KEYS)[number];

export type SafetyProfileFormState = SafetyBilingualFields & {
  display_policy: SafetyDisplayPolicy;
  requires_acknowledgement: boolean;
  code: string;
};

export const EMPTY_SAFETY_PROFILE_FORM: SafetyProfileFormState = {
  code: '',
  title_en: '',
  title_he: '',
  before_en: '',
  before_he: '',
  stop_en: '',
  stop_he: '',
  after_stop_en: '',
  after_stop_he: '',
  urgent_help_en: '',
  urgent_help_he: '',
  display_policy: 'once_per_version',
  requires_acknowledgement: false,
};

export const SAFETY_DISPLAY_POLICY_OPTIONS: SafetyDisplayPolicy[] = [
  'available',
  'once_per_version',
  'every_start',
];

export function emptySafetyProfileForm(): SafetyProfileFormState {
  return { ...EMPTY_SAFETY_PROFILE_FORM };
}

export function formFromVersion(
  version: SafetyVersionDetail | null | undefined,
  code = '',
): SafetyProfileFormState {
  if (!version) return { ...emptySafetyProfileForm(), code };
  return {
    code,
    title_en: version.title_en ?? '',
    title_he: version.title_he ?? '',
    before_en: version.before_en ?? '',
    before_he: version.before_he ?? '',
    stop_en: version.stop_en ?? '',
    stop_he: version.stop_he ?? '',
    after_stop_en: version.after_stop_en ?? '',
    after_stop_he: version.after_stop_he ?? '',
    urgent_help_en: version.urgent_help_en ?? '',
    urgent_help_he: version.urgent_help_he ?? '',
    display_policy: version.display_policy || 'once_per_version',
    requires_acknowledgement: version.requires_acknowledgement === true,
  };
}

export function formFromProfileDetail(detail: SafetyProfileDetail): SafetyProfileFormState {
  const draft = detail.open_draft_content;
  const approved = detail.current_approved_content;
  return formFromVersion(draft ?? approved, detail.code);
}

export function safetyFormsEqual(a: SafetyProfileFormState, b: SafetyProfileFormState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function toSafetyDraftBody(
  form: SafetyProfileFormState,
  options?: { includeCode?: boolean; expected_updated_at?: string },
): SafetyDraftWritableFields {
  const body: SafetyDraftWritableFields = {
    title_en: form.title_en,
    title_he: form.title_he,
    before_en: form.before_en,
    before_he: form.before_he,
    stop_en: form.stop_en,
    stop_he: form.stop_he,
    after_stop_en: form.after_stop_en,
    after_stop_he: form.after_stop_he,
    urgent_help_en: form.urgent_help_en,
    urgent_help_he: form.urgent_help_he,
    display_policy: form.display_policy,
    requires_acknowledgement: form.requires_acknowledgement,
  };
  if (options?.includeCode && form.code.trim()) {
    body.code = form.code.trim();
  }
  if (options?.expected_updated_at) {
    body.expected_updated_at = options.expected_updated_at;
  }
  return body;
}

/** Fields required for approval (both languages). */
export function missingBilingualApprovalFields(form: SafetyProfileFormState): string[] {
  const missing: string[] = [];
  for (const key of SAFETY_BILINGUAL_FIELD_KEYS) {
    const en = form[`${key}_en` as keyof SafetyProfileFormState];
    const he = form[`${key}_he` as keyof SafetyProfileFormState];
    if (typeof en !== 'string' || !en.trim()) missing.push(`${key}_en`);
    if (typeof he !== 'string' || !he.trim()) missing.push(`${key}_he`);
  }
  return missing;
}

export function safetyUsageMessageKey(count: number): 'usageNone' | 'usageCount' {
  return count > 0 ? 'usageCount' : 'usageNone';
}

export function profileTitle(
  profile: Pick<SafetyProfileSummary, 'current_approved_version' | 'open_draft_version' | 'code'>,
  locale: 'he' | 'en',
): string {
  const approved = profile.current_approved_version;
  const draft = profile.open_draft_version;
  if (locale === 'he') {
    return (
      approved?.title_he?.trim() ||
      draft?.title_he?.trim() ||
      approved?.title_en?.trim() ||
      draft?.title_en?.trim() ||
      profile.code
    );
  }
  return (
    approved?.title_en?.trim() ||
    draft?.title_en?.trim() ||
    approved?.title_he?.trim() ||
    draft?.title_he?.trim() ||
    profile.code
  );
}

export function assignmentTitle(
  assignment: {
    approved_title_he: string | null;
    approved_title_en: string | null;
    profile_code: string | null;
  },
  locale: 'he' | 'en',
): string {
  if (locale === 'he') {
    return (
      assignment.approved_title_he?.trim() ||
      assignment.approved_title_en?.trim() ||
      assignment.profile_code ||
      ''
    );
  }
  return (
    assignment.approved_title_en?.trim() ||
    assignment.approved_title_he?.trim() ||
    assignment.profile_code ||
    ''
  );
}

export function reorderProfileIds(ids: number[], fromIndex: number, toIndex: number): number[] {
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

/** Order-sensitive assignment dirty check for unsaved selection / reorder / remove. */
export function isSafetyAssignmentSelectionDirty(
  selectedIds: readonly number[],
  baselineIds: readonly number[],
): boolean {
  if (selectedIds.length !== baselineIds.length) return true;
  return selectedIds.some((id, index) => id !== baselineIds[index]);
}

/**
 * Merge approve-and-attach server assignments into a dirty local selection
 * without dropping unsaved picks or restores.
 */
export function mergeAttachedProfileIds(
  localSelectedIds: number[],
  localBaselineIds: number[],
  serverAssignmentIds: number[],
): { selectedIds: number[]; baselineIds: number[] } {
  const newlyOnServer = serverAssignmentIds.filter((id) => !localBaselineIds.includes(id));
  const selectedIds = [...localSelectedIds];
  const baselineIds = [...localBaselineIds];
  for (const id of newlyOnServer) {
    if (!selectedIds.includes(id)) selectedIds.push(id);
    if (!baselineIds.includes(id)) baselineIds.push(id);
  }
  return { selectedIds, baselineIds };
}

export function canAssignSafetyProfiles(
  permissions: ContentReviewPermissions | ContentReviewStudioAccess | null | undefined,
): boolean {
  if (!permissions) return false;
  if ('permitted_actions' in permissions) {
    return (
      permissions.permitted_actions.assign_safety_profiles === true ||
      permissions.permitted_actions.confirm_safety_review === true ||
      permissions.can_confirm_safety === true
    );
  }
  return canConfirmSafetyReview(permissions);
}

export function canViewSafetyDrafts(
  permissions: ContentReviewPermissions | ContentReviewStudioAccess | null | undefined,
): boolean {
  if (!permissions) return false;
  if ('permitted_actions' in permissions) {
    return (
      permissions.permitted_actions.view_safety_drafts === true ||
      permissions.permitted_actions.edit_safety_drafts === true ||
      permissions.permitted_actions.approve_safety_profiles === true ||
      permissions.can_edit_safety_drafts === true ||
      permissions.can_approve_safety_profiles === true
    );
  }
  return canEditSafetyDrafts(permissions) || canApproveSafetyProfiles(permissions);
}

export function displayPolicyLabelKey(policy: string): string {
  switch (policy) {
    case 'available':
      return 'safety.policyAvailable';
    case 'once_per_version':
      return 'safety.policyOncePerVersion';
    case 'every_start':
      return 'safety.policyEveryStart';
    default:
      return 'safety.policyUnknown';
  }
}

export function displayPolicyHelpKey(policy: string): string {
  switch (policy) {
    case 'available':
      return 'safety.policyAvailableHelp';
    case 'once_per_version':
      return 'safety.policyOncePerVersionHelp';
    case 'every_start':
      return 'safety.policyEveryStartHelp';
    default:
      return 'safety.policyUnknownHelp';
  }
}

export const SAFETY_VERSION_STATUSES = ['draft', 'approved', 'retired'] as const;

export type SafetyVersionStatus = (typeof SAFETY_VERSION_STATUSES)[number];

export function isSafetyVersionStatus(value: string): value is SafetyVersionStatus {
  return (SAFETY_VERSION_STATUSES as readonly string[]).includes(value);
}

/** Localized label key for backend lifecycle values. Never returns a raw enum. */
export function safetyVersionStatusLabelKey(
  status: string,
): 'safety.statusDraft' | 'safety.statusApproved' | 'safety.statusRetired' | 'safety.statusUnknown' {
  switch (status) {
    case 'draft':
      return 'safety.statusDraft';
    case 'approved':
      return 'safety.statusApproved';
    case 'retired':
      return 'safety.statusRetired';
    default:
      return 'safety.statusUnknown';
  }
}

export const SAFETY_GUIDANCE_SECTIONS = [
  { key: 'before', headingKey: 'safety.fieldBefore' },
  { key: 'stop', headingKey: 'safety.fieldStop' },
  { key: 'after_stop', headingKey: 'safety.fieldAfterStop' },
  { key: 'urgent_help', headingKey: 'safety.fieldUrgentHelp' },
] as const;

export type SafetyGuidanceSectionKey = (typeof SAFETY_GUIDANCE_SECTIONS)[number]['key'];

export function safetyGuidanceText(
  content: {
    before_en?: string | null;
    before_he?: string | null;
    stop_en?: string | null;
    stop_he?: string | null;
    after_stop_en?: string | null;
    after_stop_he?: string | null;
    urgent_help_en?: string | null;
    urgent_help_he?: string | null;
  },
  section: SafetyGuidanceSectionKey,
  lang: 'he' | 'en',
): string {
  const field = `${section}_${lang}` as keyof typeof content;
  const value = content[field];
  return typeof value === 'string' ? value : '';
}

export function safetyGuidanceTitle(
  content: { title_en?: string | null; title_he?: string | null },
  lang: 'he' | 'en',
): string {
  if (lang === 'he') {
    return content.title_he?.trim() || content.title_en?.trim() || '';
  }
  return content.title_en?.trim() || content.title_he?.trim() || '';
}

/** Chrome labels for guidance sections. Follow content language, not Studio UI language. */
export function safetyGuidanceHeading(
  section: SafetyGuidanceSectionKey,
  lang: 'he' | 'en',
): string {
  const headings = {
    he: {
      before: 'לפני התרגול',
      stop: 'מתי לעצור',
      after_stop: 'מה לעשות לאחר העצירה',
      urgent_help: 'מתי לפנות לעזרה דחופה',
    },
    en: {
      before: 'Before practice',
      stop: 'When to stop',
      after_stop: 'What to do after stopping',
      urgent_help: 'When to seek urgent help',
    },
  } as const;
  return headings[lang][section];
}

export function safetyGuidanceEmptyLabel(lang: 'he' | 'en'): string {
  return lang === 'he' ? 'לא צוין' : 'None listed';
}
