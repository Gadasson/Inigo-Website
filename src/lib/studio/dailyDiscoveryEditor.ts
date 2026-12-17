import type {
  DailyDiscoveryLanguage,
  DailyDiscoveryOption,
  DailyDiscoveryPerms,
  DailyDiscoveryProblem,
  DailyDiscoveryTarget,
  DailyDiscoveryTargetKind,
  DailyDiscoveryTimerPracticeType,
  DailyDiscoveryVersion,
} from '@/lib/api/studioDailyDiscovery';

export const DAILY_DISCOVERY_LANGUAGES: DailyDiscoveryLanguage[] = ['he', 'en'];

export const TIMER_PRACTICE_TYPES: DailyDiscoveryTimerPracticeType[] = [
  'meditation',
  'walking',
  'breathing',
];

export const TARGET_KINDS: DailyDiscoveryTargetKind[] = ['', 'timer', 'guided', 'gratitude'];

/** Whole minutes allowed by the Studio API contract (60–10800 seconds). */
export const TIMER_MIN_MINUTES = 1;
export const TIMER_MAX_MINUTES = 180;

export type DailyDiscoveryOptionDraft = {
  position: 1 | 2;
  label: string;
  description: string;
  target_hint: string;
  target: DailyDiscoveryTarget;
  fallback: DailyDiscoveryTarget | null;
};

export type DailyDiscoveryFormState = {
  title: string;
  message: string;
  question: string;
  options: [DailyDiscoveryOptionDraft, DailyDiscoveryOptionDraft];
};

export function emptyTarget(): DailyDiscoveryTarget {
  return { kind: '' };
}

export function emptyOptionDraft(position: 1 | 2): DailyDiscoveryOptionDraft {
  return {
    position,
    label: '',
    description: '',
    target_hint: '',
    target: emptyTarget(),
    fallback: null,
  };
}

export function emptyFormState(): DailyDiscoveryFormState {
  return {
    title: '',
    message: '',
    question: '',
    options: [emptyOptionDraft(1), emptyOptionDraft(2)],
  };
}

function normalizeTarget(raw: DailyDiscoveryTarget | null | undefined): DailyDiscoveryTarget {
  if (!raw || !raw.kind) return emptyTarget();
  if (raw.kind === 'timer') {
    return {
      kind: 'timer',
      practice_type: raw.practice_type || 'meditation',
      duration_seconds: raw.duration_seconds ?? 180,
    };
  }
  if (raw.kind === 'guided') {
    return {
      kind: 'guided',
      guided_session_id: raw.guided_session_id || '',
    };
  }
  if (raw.kind === 'gratitude') {
    return { kind: 'gratitude' };
  }
  return emptyTarget();
}

function optionFromServer(option: DailyDiscoveryOption | undefined, position: 1 | 2): DailyDiscoveryOptionDraft {
  if (!option) return emptyOptionDraft(position);
  return {
    position,
    label: option.label || '',
    description: option.description || '',
    target_hint: option.target_hint || '',
    target: normalizeTarget(option.target),
    fallback: option.fallback ? normalizeTarget(option.fallback) : null,
  };
}

export function formStateFromVersion(version: DailyDiscoveryVersion | null | undefined): DailyDiscoveryFormState {
  if (!version) return emptyFormState();
  const options = version.options ?? [];
  const first = options.find((row) => row.position === 1) ?? options[0];
  const second = options.find((row) => row.position === 2) ?? options[1];
  return {
    title: version.title || '',
    message: version.message || '',
    question: version.question || '',
    options: [optionFromServer(first, 1), optionFromServer(second, 2)],
  };
}

export function targetPayloadForSave(target: DailyDiscoveryTarget | null): DailyDiscoveryTarget | null {
  if (!target || !target.kind) return { kind: '' };
  if (target.kind === 'timer') {
    return {
      kind: 'timer',
      practice_type: target.practice_type || 'meditation',
      duration_seconds: target.duration_seconds ?? null,
    };
  }
  if (target.kind === 'guided') {
    return {
      kind: 'guided',
      guided_session_id: target.guided_session_id || '',
    };
  }
  return { kind: 'gratitude' };
}

export function buildSaveDraftBody(form: DailyDiscoveryFormState, expectedRevision: number) {
  return {
    title: form.title,
    message: form.message,
    question: form.question,
    expected_revision: expectedRevision,
    options: form.options.map((option) => ({
      position: option.position,
      label: option.label,
      description: option.description,
      target_hint: option.target_hint,
      target: targetPayloadForSave(option.target),
      fallback: option.fallback ? targetPayloadForSave(option.fallback) : null,
    })),
  };
}

export function minutesFromSeconds(seconds: number | null | undefined): number {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return 3;
  return Math.max(TIMER_MIN_MINUTES, Math.min(TIMER_MAX_MINUTES, Math.round(seconds / 60)));
}

export function secondsFromMinutes(minutes: number): number {
  const clamped = Math.max(TIMER_MIN_MINUTES, Math.min(TIMER_MAX_MINUTES, Math.round(minutes)));
  return clamped * 60;
}

export function dayStatusFlags(day: {
  has_calendar_entry: boolean;
  draft_version: unknown;
  published_version: unknown;
  missing_targets: boolean;
}): {
  hasDraft: boolean;
  hasPublished: boolean;
  missingTargets: boolean;
  empty: boolean;
} {
  const hasDraft = day.draft_version != null;
  const hasPublished = day.published_version != null;
  return {
    hasDraft,
    hasPublished,
    missingTargets: day.missing_targets === true,
    empty: !day.has_calendar_entry,
  };
}

export function messagePreviewFromDay(day: {
  draft_version?: { message?: string } | null;
  published_version?: { message?: string } | null;
}): string {
  const raw = day.draft_version?.message || day.published_version?.message || '';
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  if (compact.length <= 96) return compact;
  return `${compact.slice(0, 93).trimEnd()}…`;
}

/** Readable day heading for editors, e.g. "2 בדצמבר" / "December 2". */
export function formatDiscoveryDayHeading(
  month: number,
  day: number,
  locale: 'he' | 'en',
): string {
  const date = new Date(Date.UTC(2024, month - 1, day));
  return new Intl.DateTimeFormat(locale === 'he' ? 'he-IL' : 'en-US', {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function problemsForOptionField(
  problems: DailyDiscoveryProblem[] | undefined,
  position: number,
  field: 'target' | 'fallback' | 'label' | 'description' | string,
): DailyDiscoveryProblem[] {
  if (!problems?.length) return [];
  return problems.filter(
    (problem) =>
      problem.scope === 'option' &&
      problem.position === position &&
      (problem.field === field || (!problem.field && field === 'target')),
  );
}

export function problemsForVersionField(
  problems: DailyDiscoveryProblem[] | undefined,
  field: string,
): DailyDiscoveryProblem[] {
  if (!problems?.length) return [];
  return problems.filter((problem) => problem.scope !== 'option' && problem.field === field);
}

export function canEditDailyDiscovery(access: DailyDiscoveryPerms | null | undefined): boolean {
  return access?.can_edit === true;
}

export function canPublishDailyDiscovery(access: DailyDiscoveryPerms | null | undefined): boolean {
  return access?.can_publish === true;
}

export function usersSeeVersion(
  published: DailyDiscoveryVersion | null | undefined,
  draft: DailyDiscoveryVersion | null | undefined,
): 'published' | 'none' {
  if (published) return 'published';
  void draft;
  return 'none';
}

export function editingVersion(
  published: DailyDiscoveryVersion | null | undefined,
  draft: DailyDiscoveryVersion | null | undefined,
): DailyDiscoveryVersion | null {
  return draft ?? published ?? null;
}

export function monthLabelKey(month: number): `month.${number}` {
  return `month.${month}` as `month.${number}`;
}

export function formatDateKey(month: number, day: number): string {
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
