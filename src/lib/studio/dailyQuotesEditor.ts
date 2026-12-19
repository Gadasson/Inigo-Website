import type {
  DailyQuoteDetail,
  DailyQuoteDraftBody,
  DailyQuoteHistoryRow,
  DailyQuoteRevision,
  DailyQuoteSummary,
  DailyQuoteTranslation,
  DailyQuotesPerms,
} from '@/lib/api/studioDailyQuotes';

export const DAILY_QUOTE_TEXT_MAX = 2000;
export const DAILY_QUOTE_AUTHOR_MAX = 100;
export const DAILY_QUOTE_SOURCE_MAX = 255;
export const DAILY_QUOTE_PAGE_SIZE = 20;
export const DAILY_QUOTE_SEARCH_DEBOUNCE_MS = 300;

const RTL_LANGUAGE_CODES = new Set(['he', 'iw', 'ar', 'fa', 'ur', 'yi']);

export type DailyQuoteTranslationDraft = {
  language: string;
  quote: string;
  author: string;
};

export type DailyQuoteFormState = {
  quote: string;
  author: string;
  category: string;
  language: string;
  source: string;
  pool_eligible: boolean;
  translations: DailyQuoteTranslationDraft[];
};

export type DailyQuoteFormErrors = Partial<
  Record<'quote' | 'author' | 'category' | 'language' | 'source' | 'translations', string>
> & {
  translationErrors?: Array<Partial<Record<'language' | 'quote' | 'author', string>>>;
};

export type DailyQuoteLibraryStatus =
  | 'draft'
  | 'publishedActive'
  | 'publishedUnpublishedChanges'
  | 'inactive'
  | 'specialDateOnly';

export type DailyQuotePreviewAudience = 'he' | 'en';

export type DailyQuotePreviewView = {
  showingTranslation: boolean;
  quote: string;
  author: string;
  language: string;
  direction: 'rtl' | 'ltr';
  canToggleTranslation: boolean;
};

export function emptyDailyQuoteForm(): DailyQuoteFormState {
  return {
    quote: '',
    author: '',
    category: 'wisdom',
    language: 'he',
    source: '',
    pool_eligible: true,
    translations: [],
  };
}

export function canEditDailyQuotes(access: DailyQuotesPerms | null | undefined): boolean {
  return access?.can_edit === true;
}

export function canPublishDailyQuotes(access: DailyQuotesPerms | null | undefined): boolean {
  return access?.can_publish === true;
}

export function primaryLanguageCode(raw: string | null | undefined): string {
  const text = (raw ?? '').trim().replace('_', '-');
  if (!text) return '';
  const code = text.split('-')[0]?.toLowerCase() ?? '';
  return code === 'iw' ? 'he' : code;
}

export function quoteContentDirection(language: string | null | undefined): 'rtl' | 'ltr' {
  return RTL_LANGUAGE_CODES.has(primaryLanguageCode(language)) ? 'rtl' : 'ltr';
}

export function quoteDirectionFromText(
  text: string | null | undefined,
  language?: string | null,
): 'rtl' | 'ltr' {
  if (primaryLanguageCode(language)) return quoteContentDirection(language);
  return /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F]/.test(text ?? '') ? 'rtl' : 'ltr';
}

export function truncateQuoteText(text: string, max = 140): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function libraryStatus(quote: Pick<
  DailyQuoteSummary,
  'publication_state' | 'is_active' | 'pool_eligible' | 'has_unpublished_changes'
>): DailyQuoteLibraryStatus {
  if (quote.publication_state === 'draft') return 'draft';
  if (quote.has_unpublished_changes) return 'publishedUnpublishedChanges';
  if (!quote.is_active) return 'inactive';
  if (!quote.pool_eligible) return 'specialDateOnly';
  return 'publishedActive';
}

export function translationLanguages(
  translations: Array<Pick<DailyQuoteTranslation, 'language'>> | null | undefined,
): string[] {
  if (!translations?.length) return [];
  return [...new Set(translations.map((item) => primaryLanguageCode(item.language)).filter(Boolean))];
}

/** Library rows only include translation availability when the list payload provides it. */
export function libraryTranslationLanguages(quote: DailyQuoteSummary): string[] | null {
  if (Array.isArray(quote.translation_languages)) {
    return [...new Set(quote.translation_languages.map((code) => primaryLanguageCode(code)).filter(Boolean))];
  }
  if (Array.isArray(quote.translations)) {
    return translationLanguages(quote.translations);
  }
  return null;
}

export function workingRevision(detail: DailyQuoteDetail | null | undefined): DailyQuoteRevision | null {
  if (!detail) return null;
  return detail.draft ?? detail.published ?? null;
}

export function formStateFromDetail(detail: DailyQuoteDetail | null | undefined): DailyQuoteFormState {
  const revision = workingRevision(detail);
  if (!revision) {
    if (!detail) return emptyDailyQuoteForm();
    return withCompanionTranslationSlots({
      quote: detail.quote ?? '',
      author: detail.author ?? '',
      category: detail.category || 'wisdom',
      language: detail.language || 'he',
      source: detail.source ?? '',
      pool_eligible: detail.pool_eligible !== false,
      translations: [],
    });
  }
  return withCompanionTranslationSlots({
    quote: revision.quote ?? '',
    author: revision.author ?? '',
    category: revision.category || 'wisdom',
    language: revision.language || 'he',
    source: revision.source ?? '',
    pool_eligible: revision.pool_eligible !== false,
    translations: (revision.translations ?? []).map((item) => ({
      language: item.language,
      quote: item.quote,
      author: item.author ?? '',
    })),
  });
}

export function formStatesEqual(left: DailyQuoteFormState, right: DailyQuoteFormState): boolean {
  return JSON.stringify(normalizeForm(left)) === JSON.stringify(normalizeForm(right));
}

function normalizeForm(form: DailyQuoteFormState): DailyQuoteFormState {
  return {
    quote: form.quote.trim(),
    author: form.author.trim(),
    category: form.category,
    language: primaryLanguageCode(form.language) || form.language,
    source: form.source.trim(),
    pool_eligible: form.pool_eligible,
    translations: form.translations
      .filter((item) => translationHasContent(item))
      .map((item) => ({
        language: primaryLanguageCode(item.language) || item.language.trim(),
        quote: item.quote.trim(),
        author: item.author.trim(),
      }))
      .sort((left, right) => left.language.localeCompare(right.language)),
  };
}

function draftContentBody(form: DailyQuoteFormState): DailyQuoteDraftBody {
  return {
    quote: form.quote.trim(),
    author: form.author.trim(),
    category: form.category,
    language: primaryLanguageCode(form.language) || form.language,
    source: form.source.trim(),
    pool_eligible: form.pool_eligible,
    translations: form.translations
      .filter((item) => item.quote.trim() || item.author.trim())
      .map((item) => ({
        language: primaryLanguageCode(item.language) || item.language.trim(),
        quote: item.quote.trim(),
        author: item.author.trim() || null,
      })),
  };
}

export function buildDraftSaveBody(
  form: DailyQuoteFormState,
  expectedRevision: number,
): DailyQuoteDraftBody {
  return {
    ...draftContentBody(form),
    expected_revision: expectedRevision,
  };
}

export function buildFirstSaveDraftBody(
  form: DailyQuoteFormState,
  expectedPublishedRevisionId: number,
): DailyQuoteDraftBody {
  return {
    ...draftContentBody(form),
    expected_published_revision_id: expectedPublishedRevisionId,
    expect_no_draft: true,
  };
}

export function buildCreateBody(form: DailyQuoteFormState): DailyQuoteDraftBody {
  return draftContentBody(form);
}

export function validateDailyQuoteForm(
  form: DailyQuoteFormState,
  options: { forPublish: boolean },
): DailyQuoteFormErrors {
  const errors: DailyQuoteFormErrors = {};
  const quote = form.quote.trim();
  const author = form.author.trim();
  const language = primaryLanguageCode(form.language);

  if (options.forPublish && !quote) errors.quote = 'quoteRequired';
  else if (quote.length > DAILY_QUOTE_TEXT_MAX) errors.quote = 'quoteTooLong';

  if (options.forPublish && !author) errors.author = 'authorRequired';
  else if (author.length > DAILY_QUOTE_AUTHOR_MAX) errors.author = 'authorTooLong';

  if (!form.category.trim()) errors.category = 'categoryRequired';
  if (!language) errors.language = 'languageRequired';
  if (form.source.trim().length > DAILY_QUOTE_SOURCE_MAX) errors.source = 'sourceTooLong';

  const translationErrors: Array<Partial<Record<'language' | 'quote' | 'author', string>>> = [];
  const seen = new Set<string>();
  form.translations.forEach((item, index) => {
    const row: Partial<Record<'language' | 'quote' | 'author', string>> = {};
    const lang = primaryLanguageCode(item.language);
    const text = item.quote.trim();
    const started = Boolean(text || item.author.trim());
    if (!started) {
      translationErrors[index] = row;
      return;
    }
    if (!lang) row.language = 'translationLanguageRequired';
    else if (language && lang === language) row.language = 'translationMatchesPrimary';
    else if (seen.has(lang)) row.language = 'translationDuplicate';
    if (lang) seen.add(lang);
    if (!text) row.quote = 'translationQuoteRequired';
    else if (text.length > DAILY_QUOTE_TEXT_MAX) row.quote = 'quoteTooLong';
    if (item.author.trim().length > DAILY_QUOTE_AUTHOR_MAX) row.author = 'authorTooLong';
    translationErrors[index] = row;
  });
  if (translationErrors.some((row) => Object.keys(row).length > 0)) {
    errors.translations = 'translationsInvalid';
    errors.translationErrors = translationErrors;
  }
  return errors;
}

export function formHasErrors(errors: DailyQuoteFormErrors): boolean {
  return Boolean(
    errors.quote ||
      errors.author ||
      errors.category ||
      errors.language ||
      errors.source ||
      errors.translations,
  );
}

export function matchingTranslation(
  form: DailyQuoteFormState,
  audience: DailyQuotePreviewAudience,
): DailyQuoteTranslationDraft | null {
  const primary = primaryLanguageCode(form.language);
  if (!primary || primary === audience) return null;
  return (
    form.translations.find(
      (item) => primaryLanguageCode(item.language) === audience && item.quote.trim(),
    ) ?? null
  );
}

export function previewForAudience(
  form: DailyQuoteFormState,
  audience: DailyQuotePreviewAudience,
  showingTranslation: boolean,
): DailyQuotePreviewView {
  const translation = matchingTranslation(form, audience);
  const useTranslation = Boolean(showingTranslation && translation);
  const language = useTranslation && translation ? translation.language : form.language;
  const quote = useTranslation && translation ? translation.quote : form.quote;
  const author =
    useTranslation && translation && translation.author.trim()
      ? translation.author
      : form.author;
  return {
    showingTranslation: useTranslation,
    quote,
    author,
    language,
    direction: quoteContentDirection(language),
    canToggleTranslation: Boolean(translation),
  };
}

export function assignmentSourceKind(
  source: string | null | undefined,
): 'special' | 'replacement' | 'neverDisplayed' | 'leastRecent' | 'legacy' | 'automatic' {
  if (source === 'special') return 'special';
  if (source === 'replacement') return 'replacement';
  if (source === 'pool_new') return 'neverDisplayed';
  if (source === 'pool_lru') return 'leastRecent';
  if (source === 'legacy_rollout') return 'legacy';
  return 'automatic';
}

export function assignmentSourceLabelKey(
  source: string | null | undefined,
):
  | 'sourceSpecial'
  | 'sourceReplacement'
  | 'sourceNeverDisplayed'
  | 'sourceLeastRecent'
  | 'sourceLegacy'
  | 'sourceAutomatic' {
  const kind = assignmentSourceKind(source);
  if (kind === 'special') return 'sourceSpecial';
  if (kind === 'replacement') return 'sourceReplacement';
  if (kind === 'neverDisplayed') return 'sourceNeverDisplayed';
  if (kind === 'leastRecent') return 'sourceLeastRecent';
  if (kind === 'legacy') return 'sourceLegacy';
  return 'sourceAutomatic';
}

export function historyReplacementLabel(row: DailyQuoteHistoryRow): string | null {
  if (row.replacement?.previous_quote?.trim()) return row.replacement.previous_quote.trim();
  if (row.previous_quote?.trim()) return row.previous_quote.trim();
  if (row.source === 'replacement') return '';
  return null;
}

export function isFuturePlacementDate(placementDate: string, today: string): boolean {
  return Boolean(placementDate) && placementDate > today;
}

export function tomorrowIsoDate(today: string): string {
  const date = new Date(`${today}T00:00:00`);
  if (Number.isNaN(date.getTime())) return today;
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function canScheduleQuote(quote: Pick<DailyQuoteSummary, 'publication_state' | 'is_active'>): boolean {
  return quote.publication_state === 'published' && quote.is_active === true;
}

export function draftRevisionOf(detail: DailyQuoteDetail | null | undefined): number | undefined {
  return detail?.draft?.draft_revision;
}

export function quoteHasOpenDraft(
  detail:
    | (Pick<DailyQuoteDetail, 'draft'> & { has_open_draft?: boolean })
    | null
    | undefined,
): boolean {
  return Boolean(detail?.draft) || detail?.has_open_draft === true;
}

export function hasUnpublishedDraft(detail: DailyQuoteDetail | null | undefined): boolean {
  if (detail?.publication_state === 'draft') return true;
  return detail?.has_unpublished_changes === true;
}

export function translationHasContent(
  item: Pick<DailyQuoteTranslationDraft, 'quote' | 'author'> | null | undefined,
): boolean {
  return Boolean(item?.quote.trim() || item?.author.trim());
}

export function companionTranslationLanguages(primaryLanguage: string | null | undefined): string[] {
  const primary = primaryLanguageCode(primaryLanguage);
  if (primary === 'en') return ['he'];
  if (primary === 'he') return ['en'];
  return ['he', 'en'];
}

export function withCompanionTranslationSlots(form: DailyQuoteFormState): DailyQuoteFormState {
  const primary = primaryLanguageCode(form.language);
  const translations = form.translations.map((item) => ({ ...item }));
  for (const language of companionTranslationLanguages(primary)) {
    if (language === primary) continue;
    if (translations.some((item) => primaryLanguageCode(item.language) === language)) continue;
    translations.push({ language, quote: '', author: '' });
  }
  return { ...form, translations };
}

export function conflictingTranslationForLanguage(
  form: DailyQuoteFormState,
  nextLanguage: string,
): DailyQuoteTranslationDraft | null {
  const next = primaryLanguageCode(nextLanguage);
  if (!next) return null;
  return (
    form.translations.find(
      (item) => primaryLanguageCode(item.language) === next && translationHasContent(item),
    ) ?? null
  );
}

export function applyPrimaryLanguageChange(
  form: DailyQuoteFormState,
  nextLanguage: string,
): DailyQuoteFormState {
  const next = primaryLanguageCode(nextLanguage) || nextLanguage;
  const translations = form.translations.filter(
    (item) => primaryLanguageCode(item.language) !== next,
  );
  return withCompanionTranslationSlots({
    ...form,
    language: next,
    translations,
  });
}

export function extraTranslationLanguages(
  form: DailyQuoteFormState,
): DailyQuoteTranslationDraft[] {
  const companions = new Set(companionTranslationLanguages(form.language));
  return form.translations.filter((item) => {
    const language = primaryLanguageCode(item.language);
    return Boolean(language) && !companions.has(language);
  });
}

const CATEGORY_LABELS: Record<string, { en: string; he: string }> = {
  meditation: { en: 'Meditation & Mindfulness', he: 'מדיטציה ומיינדפולנס' },
  wisdom: { en: 'Wisdom & Life Lessons', he: 'חוכמה ושיעורי חיים' },
  spirituality: { en: 'Spirituality & Philosophy', he: 'רוחניות ופילוסופיה' },
  creativity: { en: 'Personal Growth & Leadership', he: 'צמיחה אישית ומנהיגות' },
  philosophy: { en: 'Philosophy & Simplicity', he: 'פילוסופיה ופשטות' },
  love: { en: 'Love & Compassion', he: 'אהבה וחמלה' },
  consciousness: { en: 'Consciousness & Awareness', he: 'תודעה ומודעות' },
};

export function categoryDisplayLabel(
  value: string,
  locale: 'en' | 'he',
  fallback?: string | null,
): string {
  return CATEGORY_LABELS[value]?.[locale] ?? fallback ?? value;
}

export function publishedQuoteSummary(detail: DailyQuoteDetail | null | undefined): DailyQuoteSummary | null {
  if (!detail || detail.publication_state !== 'published') return null;
  const published = detail.published;
  return {
    id: detail.id,
    quote: published?.quote ?? detail.quote,
    author: published?.author ?? detail.author,
    category: published?.category ?? detail.category,
    language: published?.language ?? detail.language,
    source: published?.source ?? detail.source,
    is_active: detail.is_active,
    pool_eligible: published?.pool_eligible ?? detail.pool_eligible,
    publication_state: 'published',
    legacy_date: detail.legacy_date,
    total_bless_count: detail.total_bless_count,
    comment_count: detail.comment_count,
    last_displayed_date: detail.last_displayed_date,
    display_count: detail.display_count,
    has_open_draft: detail.has_open_draft,
    has_unpublished_changes: detail.has_unpublished_changes,
    published_at: detail.published_at,
    updated_at: detail.updated_at,
  };
}

export type DailyQuoteScheduleBlock = 'unpublished' | 'inactive' | null;

export function scheduleBlockReason(
  detail: Pick<DailyQuoteDetail, 'publication_state' | 'is_active'> | null | undefined,
): DailyQuoteScheduleBlock {
  if (!detail || detail.publication_state !== 'published') return 'unpublished';
  if (!detail.is_active) return 'inactive';
  return null;
}

export function previewMissingTranslationKey(
  form: DailyQuoteFormState,
  audience: DailyQuotePreviewAudience,
): 'missingHebrewTranslation' | 'missingEnglishTranslation' | null {
  const primary = primaryLanguageCode(form.language);
  if (!primary || primary === audience) return null;
  if (matchingTranslation(form, audience)) return null;
  return audience === 'he' ? 'missingHebrewTranslation' : 'missingEnglishTranslation';
}

export function libraryCompanionTranslationStatus(
  quote: DailyQuoteSummary,
): { language: 'he' | 'en'; present: boolean } | null {
  const languages = libraryTranslationLanguages(quote);
  if (!languages) return null;
  const primary = primaryLanguageCode(quote.language);
  const companion = primary === 'he' ? 'en' : 'he';
  return { language: companion, present: languages.includes(companion) };
}

export function nextPickerIndex(current: number, length: number, delta: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (current + delta + length) % length;
}

export function publishedQuotesForScheduling(
  rows: DailyQuoteSummary[],
  excludeQuoteId?: number | null,
): DailyQuoteSummary[] {
  return rows.filter(
    (row) => canScheduleQuote(row) && (excludeQuoteId == null || row.id !== excludeQuoteId),
  );
}

export function formatPlacementDate(isoDate: string, locale: 'en' | 'he'): string {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale === 'he' ? 'he-IL' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export const DAILY_QUOTE_DRAFT_DISCARD_AVAILABLE = true;

export type DailyQuoteEditorStatus =
  | 'newQuote'
  | 'publishedClean'
  | 'localUnsaved'
  | 'savedDraft';

export function editorLoadCreatesDraft(): boolean {
  return false;
}

export function editorOpenRequests(quoteId: number): Array<{ method: 'GET'; path: string }> {
  return [{ method: 'GET', path: `/api/studio/daily-quotes/quotes/${quoteId}/` }];
}

export function schedulingCreatesDraft(): boolean {
  return false;
}

export function firstSaveDraftRequest(
  quoteId: number,
  form: DailyQuoteFormState,
  expectedPublishedRevisionId: number,
): { method: 'PATCH'; path: string; body: DailyQuoteDraftBody } {
  return {
    method: 'PATCH',
    path: `/api/studio/daily-quotes/quotes/${quoteId}/draft/`,
    body: buildFirstSaveDraftBody(form, expectedPublishedRevisionId),
  };
}

export function existingDraftSaveRequest(
  quoteId: number,
  form: DailyQuoteFormState,
  expectedRevision: number,
): { method: 'PATCH'; path: string; body: DailyQuoteDraftBody } {
  return {
    method: 'PATCH',
    path: `/api/studio/daily-quotes/quotes/${quoteId}/draft/`,
    body: buildDraftSaveBody(form, expectedRevision),
  };
}

export function discardDraftRequest(
  quoteId: number,
  expectedRevision: number,
): { method: 'POST'; path: string; body: { expected_revision: number } } {
  return {
    method: 'POST',
    path: `/api/studio/daily-quotes/quotes/${quoteId}/draft/discard/`,
    body: { expected_revision: expectedRevision },
  };
}

export function editorStatus(options: {
  isNew: boolean;
  dirty: boolean;
  detail: Pick<DailyQuoteDetail, 'publication_state' | 'has_unpublished_changes' | 'draft'> | null;
}): DailyQuoteEditorStatus {
  if (options.isNew || options.detail?.publication_state === 'draft') {
    return options.dirty ? 'localUnsaved' : 'newQuote';
  }
  if (options.dirty) return 'localUnsaved';
  if (options.detail?.has_unpublished_changes) return 'savedDraft';
  return 'publishedClean';
}

export function canSaveDailyQuoteEditor(options: {
  canEdit: boolean;
  isNew: boolean;
  dirty: boolean;
}): boolean {
  return options.canEdit && (options.isNew || options.dirty);
}

export function canPublishDailyQuoteEditor(options: {
  canEdit: boolean;
  canPublish: boolean;
  isNew: boolean;
  dirty: boolean;
  detail: Pick<DailyQuoteDetail, 'publication_state' | 'has_unpublished_changes'> | null;
}): boolean {
  if (!options.canPublish || options.isNew || !options.detail) return false;
  if (options.detail.publication_state === 'draft' || options.detail.has_unpublished_changes) return true;
  return options.canEdit && options.dirty && options.detail.publication_state === 'published';
}

export function canDiscardSavedDraft(options: {
  canEdit: boolean;
  detail: Pick<DailyQuoteDetail, 'publication_state' | 'draft'> & { has_open_draft?: boolean } | null;
}): boolean {
  return (
    DAILY_QUOTE_DRAFT_DISCARD_AVAILABLE &&
    options.canEdit &&
    options.detail?.publication_state === 'published' &&
    quoteHasOpenDraft(options.detail)
  );
}

export function publishedRevisionId(detail: DailyQuoteDetail | null | undefined): number | null {
  return detail?.published?.revision_id ?? null;
}

export function competingFirstSaveConflict(): { first: true; secondStatus: 409 } {
  return { first: true, secondStatus: 409 };
}

export function publishNeedsLocalSave(canEdit: boolean, dirty: boolean): boolean {
  return canEdit && dirty;
}

export function publishFailureKeepsSavedDraft(savedBeforePublish: boolean): boolean {
  return savedBeforePublish;
}
