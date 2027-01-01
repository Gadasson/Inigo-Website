import { StudioApiError } from '@/lib/api/studioApiClient';
import {
  type DailyDiscoveryLanguage,
  type DailyDiscoveryProblem,
  type DailyDiscoveryTimerPracticeType,
  type DiscoveryLibraryDetail,
  type DiscoveryLibraryEntry,
  type DiscoveryLibraryPreview,
  type DiscoveryLibraryPublication,
  type DiscoveryLibraryTarget,
  parseDailyDiscoveryApiFailure,
} from '@/lib/api/studioDailyDiscovery';

export const LIBRARY_LANGUAGES = ['he', 'en'] as const;
export const LIBRARY_ACTIONS = ['none', 'meditation', 'walking', 'breathing', 'guided', 'gratitude'] as const;
export const LIBRARY_TEXT_LIMITS = {
  label: 120, category: 64, editorial_reference: 1000, headline: 120, body: 1000, actionLabel: 120, reason: 1000,
} as const;

type LibraryAction = (typeof LIBRARY_ACTIONS)[number];
type LocalizedDraft = { headline: string; body: string; actionLabel: string; guidedId: string };

export type LibraryDraft = Omit<DiscoveryLibraryEntry, 'translations'> & {
  action: LibraryAction | 'mismatch';
  minutes: string;
  translations: Record<DailyDiscoveryLanguage, LocalizedDraft>;
};


const EMPTY_ENTRY: DiscoveryLibraryEntry = {
  label: '',
  category: '',
  format: '',
  eligible_periods: [],
  editorial_reference: '',
  translations: { he: { headline: '', body: '', action: null }, en: { headline: '', body: '', action: null } },
};

function actionKind(target?: DiscoveryLibraryTarget): LibraryAction {
  if (!target) return 'none';
  return target.kind === 'timer' ? target.practice_type : target.kind;
}

export function isLibraryTimer(action: LibraryDraft['action']): action is DailyDiscoveryTimerPracticeType {
  return action === 'meditation' || action === 'walking' || action === 'breathing';
}

export function libraryDraftFromEntry(entry = EMPTY_ENTRY): LibraryDraft {
  const { translations, ...metadata } = entry;
  const he = translations.he.action?.target;
  const en = translations.en.action?.target;
  const matching = actionKind(he) === actionKind(en)
    && (he?.kind !== 'timer' || (en?.kind === 'timer' && he.duration_seconds === en.duration_seconds));
  const localized = (language: DailyDiscoveryLanguage): LocalizedDraft => {
    const { headline, body, action } = translations[language];
    return {
      headline, body, actionLabel: action?.label ?? '',
      guidedId: action?.target.kind === 'guided' ? action.target.guided_session_id : '',
    };
  };
  return {
    ...metadata,
    action: matching ? actionKind(he) : 'mismatch',
    minutes: String(he?.kind === 'timer' ? he.duration_seconds / 60 : en?.kind === 'timer' ? en.duration_seconds / 60 : 1),
    translations: { he: localized('he'), en: localized('en') },
  };
}

export const libraryTextLength = (text: string) => Array.from(text).length;

export function validateLibraryDraft(draft: LibraryDraft): DailyDiscoveryProblem[] {
  const problems: DailyDiscoveryProblem[] = [];
  function checkLength(field: string, value: string, limit: number) {
    if (libraryTextLength(value.trim()) > limit) problems.push({ field, code: 'text_too_long' });
  }
  checkLength('label', draft.label, LIBRARY_TEXT_LIMITS.label);
  checkLength('category', draft.category, LIBRARY_TEXT_LIMITS.category);
  checkLength('editorial_reference', draft.editorial_reference, LIBRARY_TEXT_LIMITS.editorial_reference);
  if (draft.category.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.category.trim())) {
    problems.push({ field: 'category', code: 'category_slug' });
  }
  if (draft.action === 'mismatch') problems.push({ field: 'translations', code: 'action_mismatch' });
  if (isLibraryTimer(draft.action) && (!/^\d+$/.test(draft.minutes) || Number(draft.minutes) < 1 || Number(draft.minutes) > 180)) {
    problems.push({ field: 'timer', code: 'timer_duration_invalid' });
  }
  for (const language of LIBRARY_LANGUAGES) {
    const copy = draft.translations[language];
    const field = `translations.${language}`;
    checkLength(`${field}.headline`, copy.headline, LIBRARY_TEXT_LIMITS.headline);
    checkLength(`${field}.body`, copy.body, LIBRARY_TEXT_LIMITS.body);
    if (draft.action !== 'none') {
      checkLength(`${field}.action.label`, copy.actionLabel, LIBRARY_TEXT_LIMITS.actionLabel);
    }
    if (draft.action === 'guided' && !copy.guidedId) {
      problems.push({ field: `${field}.action.target`, code: 'guided_required' });
    }
  }
  return problems;
}

export function libraryEntryFromDraft(draft: LibraryDraft): DiscoveryLibraryEntry {
  const { action, minutes, translations, ...metadata } = draft;
  const localized = (language: DailyDiscoveryLanguage) => {
    const { headline, body, actionLabel, guidedId } = translations[language];
    let target: DiscoveryLibraryTarget | null = null;
    if (isLibraryTimer(action)) {
      target = { kind: 'timer', practice_type: action, duration_seconds: Number(minutes) * 60 };
    } else if (action === 'guided') {
      target = { kind: 'guided', guided_session_id: guidedId };
    } else if (action === 'gratitude') {
      target = { kind: 'gratitude' };
    }
    return { headline, body, action: target ? { label: actionLabel, target } : null };
  };
  return { ...metadata, translations: { he: localized('he'), en: localized('en') } };
}

export function canPublishLibraryDraft(
  detail: DiscoveryLibraryDetail | null,
  preview: DiscoveryLibraryPreview | null,
  dirty: boolean,
): boolean {
  return Boolean(!dirty && detail?.access.can_publish && detail.has_draft && preview?.ready_to_publish
    && detail.revision === preview.revision && detail.discovery_id === preview.discovery_id);
}

export function libraryFailure(error: unknown) {
  const { code, problems } = parseDailyDiscoveryApiFailure(error);
  if (error instanceof StudioApiError) {
    if (error.status === 401 || error.status === 403 || code === 'permission_denied') {
      return { key: 'permissionDenied', problems: [] };
    }
    if (error.status === 404) return { key: 'notFound', problems: [] };
    if (code === 'draft_conflict') return { key: 'conflict', problems: [] };
    if (code === 'publication_withdrawn') return { key: 'withdrawnError', problems: [] };
    if (code === 'validation_failed') {
      const language = (error.body as { language?: unknown }).language;
      const fields: Record<string, string> = { title: 'headline', message: 'body', label: 'action.label', target: 'action.target' };
      return {
        key: 'validationError',
        problems: problems.map((problem) => {
          const field = problem.field ? fields[problem.field] : undefined;
          return field && problem.scope && (language === 'he' || language === 'en')
            ? { ...problem, field: `translations.${language}.${field}` }
            : problem;
        }),
      };
    }
  }
  return { key: 'requestError', problems: [] };
}

export function effectivePeriodStart(key: string): number {
  const [date, period] = key.split(':');
  const hours: Record<string, string> = { morning: '05', midday: '12', evening: '17', night: '21' };
  return Date.parse(`${date}T${hours[period]}:00:00+14:00`);
}

export function libraryPublicationState(rows: DiscoveryLibraryPublication[], now: number) {
  const withdrawal = rows.find((row) => row.kind === 'withdraw');
  let effective: DiscoveryLibraryPublication | undefined;
  let effectiveStart = -Infinity;
  // History arrives newest first, so a tie keeps the most recent operation.
  for (const row of rows) {
    if (!row.effective_period_key) continue;
    const start = effectivePeriodStart(row.effective_period_key);
    if (start <= now && start > effectiveStart) {
      effective = row;
      effectiveStart = start;
    }
  }
  return {
    latest: rows[0],
    effective: withdrawal && (!effective || effective.publication_id <= withdrawal.publication_id) ? withdrawal : effective,
    withdrawalId: withdrawal?.publication_id ?? 0,
  };
}
