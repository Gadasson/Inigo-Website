import type { DailyDiscoveryFormState } from '@/lib/studio/dailyDiscoveryEditor';
import type { DailyQuoteFormState } from '@/lib/studio/dailyQuotesEditor';
import {
  categoryDisplayLabel,
  primaryLanguageCode,
} from '@/lib/studio/dailyQuotesEditor';
import type { StudioAiDomain } from '@/lib/api/studioAi';
import {
  assistDestinationLanguage,
  isInternalQuoteMarker,
  isSupportedAssistLanguage,
  supportedQuoteTranslations,
} from '@/lib/studio/editorialAssistLifecycle';
import {
  DAILY_DISCOVERY_AI_ACTIONS,
  DAILY_QUOTES_AI_ACTIONS,
} from '@/lib/api/studioAi';

export const DAILY_DISCOVERY_ASSIST_ACTIONS = DAILY_DISCOVERY_AI_ACTIONS;
export const DAILY_QUOTES_ASSIST_ACTIONS = DAILY_QUOTES_AI_ACTIONS;

export type DailyDiscoveryAssistAction = (typeof DAILY_DISCOVERY_ASSIST_ACTIONS)[number];
export type DailyQuotesAssistAction = (typeof DAILY_QUOTES_ASSIST_ACTIONS)[number];
export type EditorialAssistAction = DailyDiscoveryAssistAction | DailyQuotesAssistAction;

export const DAILY_DISCOVERY_ASSIST_FIELDS = [
  'title',
  'message',
  'question',
  'choice_1',
  'choice_2',
  'hint_1',
  'hint_2',
] as const;

export const DAILY_QUOTES_ASSIST_FIELDS = ['quote', 'translation', 'category', 'source'] as const;

export const DAILY_QUOTE_CATEGORY_CODES = [
  'meditation',
  'wisdom',
  'spirituality',
  'creativity',
  'philosophy',
  'love',
  'consciousness',
] as const;

export type DailyDiscoveryAssistFieldId = (typeof DAILY_DISCOVERY_ASSIST_FIELDS)[number];
export type DailyQuotesAssistFieldId = (typeof DAILY_QUOTES_ASSIST_FIELDS)[number];
export type EditorialAssistFieldId = DailyDiscoveryAssistFieldId | DailyQuotesAssistFieldId;

export type EditorialAssistFieldSuggestion = {
  id: EditorialAssistFieldId;
  current: string;
  suggested: string;
  explanation: string | null;
  selected: boolean;
};

export type DailyDiscoveryAssistPatch = {
  title?: string;
  message?: string;
  question?: string;
  choice_1?: { label: string; description: string };
  choice_2?: { label: string; description: string };
  hint_1?: string;
  hint_2?: string;
};

export type DailyQuotesAssistPatch = {
  quote?: string;
  translation?: { language: string; quote: string };
  category?: string;
  source?: string;
  isOriginalSuggestion?: boolean;
};

export type ParsedEditorialSuggestion =
  | {
      ok: true;
      domain: 'daily_discovery';
      patch: DailyDiscoveryAssistPatch;
      explanation: string | null;
      warnings: string[];
      fieldExplanations: Partial<Record<DailyDiscoveryAssistFieldId, string>>;
      raw: Record<string, unknown>;
    }
  | {
      ok: true;
      domain: 'daily_quotes';
      patch: DailyQuotesAssistPatch;
      explanation: string | null;
      warnings: string[];
      fieldExplanations: Partial<Record<DailyQuotesAssistFieldId, string>>;
      raw: Record<string, unknown>;
    }
  | { ok: false; reason: 'invalid_response' };

export type EditorialAssistApplyRecord<T> = {
  before: T;
  after: T;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function choiceText(label: string, description: string): string {
  return [label.trim(), description.trim()].filter(Boolean).join('\n');
}

function warningList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (isRecord(item) && typeof item.message === 'string') return item.message.trim();
      return '';
    })
    .filter(Boolean);
}

function isCategoryCode(value: string): boolean {
  return (DAILY_QUOTE_CATEGORY_CODES as readonly string[]).includes(value);
}

function readSuggestedFields(payload: Record<string, unknown>): Record<string, unknown> | null {
  if (isRecord(payload.suggested_fields)) return payload.suggested_fields;
  return null;
}

function optionByPosition(
  value: unknown,
  position: 1 | 2,
): { label: string | null; description: string | null; target_hint: string | null } | null {
  if (!Array.isArray(value)) return null;
  const match =
    value.find((item) => isRecord(item) && asFiniteNumber(item.position) === position) ??
    value[position - 1];
  if (!isRecord(match)) return null;
  return {
    label: asString(match.label),
    description: asString(match.description),
    target_hint: asString(match.target_hint),
  };
}

function readTranslation(
  value: unknown,
  targetLanguage: 'he' | 'en',
): { language: string; quote: string } | null {
  if (!Array.isArray(value)) return null;
  const rows = value.filter(isRecord);
  const preferred = rows.find(
    (row) => primaryLanguageCode(asString(row.language) ?? '') === targetLanguage,
  );
  if (!preferred) return null;
  const quote = asString(preferred.quote);
  if (quote == null) return null;
  return {
    language: primaryLanguageCode(asString(preferred.language) ?? '') || targetLanguage,
    quote,
  };
}

function suggestedCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && isCategoryCode(item));
}

/**
 * Production visibility. AI must be enabled, usable, and permitted for the
 * domain. Domain edit rights and a writable editor are also required.
 */
export function canShowEditorialAssistEntry(options: {
  domainCanEdit: boolean;
  editorWritable: boolean;
  aiAccessAllowsDomain: boolean;
}): boolean {
  return (
    options.domainCanEdit === true &&
    options.editorWritable === true &&
    options.aiAccessAllowsDomain === true
  );
}

export function filterAssistActions<T extends string>(
  actions: readonly T[],
  available: readonly string[],
): T[] {
  const allowed = new Set(available);
  return actions.filter((action) => allowed.has(action));
}

export function assistLanguage(contentLanguage: string): 'he' | 'en' {
  return primaryLanguageCode(contentLanguage) === 'he' ? 'he' : 'en';
}

export function clampAssistInstruction(value: string): string {
  return value.trim().slice(0, 2000);
}

export function dailyDiscoveryAssistSnapshot(form: DailyDiscoveryFormState): string {
  return JSON.stringify({
    title: form.title,
    message: form.message,
    question: form.question,
    choice_1: {
      label: form.options[0].label,
      description: form.options[0].description,
      target_hint: form.options[0].target_hint,
    },
    choice_2: {
      label: form.options[1].label,
      description: form.options[1].description,
      target_hint: form.options[1].target_hint,
    },
  });
}

export function dailyQuotesAssistSnapshot(form: DailyQuoteFormState): string {
  return JSON.stringify({
    quote: form.quote,
    author: form.author,
    language: form.language,
    category: form.category,
    source: form.source,
    pool_eligible: form.pool_eligible,
    translations: form.translations.map((row) => ({
      language: primaryLanguageCode(row.language),
      quote: row.quote,
      author: row.author,
    })),
  });
}

export function isEditorialAssistSuggestionStale(
  generatedSnapshot: string,
  currentSnapshot: string,
): boolean {
  return generatedSnapshot !== currentSnapshot;
}

export function dailyDiscoveryAssistContext(options: {
  form: DailyDiscoveryFormState;
  language: string;
}): Record<string, unknown> {
  return {
    title: options.form.title,
    message: options.form.message,
    question: options.form.question,
    language: assistLanguage(options.language),
    options: options.form.options.map((option) => ({
      position: option.position,
      label: option.label,
      description: option.description,
      target_hint: option.target_hint,
    })),
  };
}

export function dailyDiscoveryAssistRequestLanguage(
  action: string,
  sourceLanguage: string,
): 'he' | 'en' {
  const source = assistLanguage(sourceLanguage);
  return action === 'translate' ? assistDestinationLanguage(source) : source;
}

export function dailyQuotesAssistRequestLanguage(
  action: string,
  sourceLanguage: string,
): 'he' | 'en' | null {
  if (!isSupportedAssistLanguage(sourceLanguage)) return null;
  const source = assistLanguage(sourceLanguage);
  return action === 'translate' ? assistDestinationLanguage(source) : source;
}

export function dailyQuotesAssistContext(form: DailyQuoteFormState): Record<string, unknown> {
  const source = primaryLanguageCode(form.language);
  return {
    quote: form.quote,
    author: form.author,
    category: form.category,
    language: source === 'he' || source === 'en' ? source : form.language,
    source: isInternalQuoteMarker(form.source) ? '' : form.source,
    pool_eligible: form.pool_eligible,
    translations: supportedQuoteTranslations(form.translations).map((row) => ({
      language: primaryLanguageCode(row.language),
      quote: row.quote,
      author: row.author,
    })),
  };
}

export function contextWithinAllowlistLimit(context: Record<string, unknown>): boolean {
  return JSON.stringify(context).length <= 8000;
}

export function parseEditorialAssistSuggestion(
  payload: unknown,
  domain: StudioAiDomain,
  options: { contentLanguage?: string; action?: string } = {},
): ParsedEditorialSuggestion {
  if (!isRecord(payload)) return { ok: false, reason: 'invalid_response' };
  const fields = readSuggestedFields(payload);
  if (!fields) return { ok: false, reason: 'invalid_response' };

  const explanation =
    typeof payload.explanation === 'string' && payload.explanation.trim()
      ? payload.explanation.trim()
      : null;
  const warnings = warningList(payload.warnings);
  const action = options.action ?? (typeof payload.action === 'string' ? payload.action : '');

  if (domain === 'daily_discovery') {
    const patch: DailyDiscoveryAssistPatch = {};
    const title = asString(fields.title);
    const message = asString(fields.message);
    const question = asString(fields.question);
    if (title != null) patch.title = title;
    if (message != null) patch.message = message;
    if (question != null) patch.question = question;

    const choice1 = optionByPosition(fields.options, 1);
    const choice2 = optionByPosition(fields.options, 2);
    if (choice1 && (choice1.label != null || choice1.description != null)) {
      patch.choice_1 = {
        label: choice1.label ?? '',
        description: choice1.description ?? '',
      };
    }
    if (choice2 && (choice2.label != null || choice2.description != null)) {
      patch.choice_2 = {
        label: choice2.label ?? '',
        description: choice2.description ?? '',
      };
    }
    if (choice1?.target_hint != null) patch.hint_1 = choice1.target_hint;
    if (choice2?.target_hint != null) patch.hint_2 = choice2.target_hint;

    if (
      patch.title == null &&
      patch.message == null &&
      patch.question == null &&
      patch.choice_1 == null &&
      patch.choice_2 == null &&
      patch.hint_1 == null &&
      patch.hint_2 == null &&
      !explanation &&
      warnings.length === 0
    ) {
      return { ok: false, reason: 'invalid_response' };
    }

    return {
      ok: true,
      domain,
      patch,
      explanation,
      warnings,
      fieldExplanations: {},
      raw: payload,
    };
  }

  const patch: DailyQuotesAssistPatch = {};
  const quote = asString(fields.quote);
  const category = asString(fields.category);
  const source = asString(fields.source);
  const translating = action === 'translate';
  const themes = translating ? [] : suggestedCategories(fields.suggested_categories);
  if (!translating) {
    if (quote != null) patch.quote = quote;
    if (category != null && isCategoryCode(category)) patch.category = category;
    if (source != null && !isInternalQuoteMarker(source) && action !== 'generate_original') {
      patch.source = source;
    }
    if (!patch.category && themes[0]) patch.category = themes[0];
  }

  const target = assistLanguage(options.contentLanguage ?? '') === 'he' ? 'en' : 'he';
  const translation = translating ? readTranslation(fields.translations, target) : null;
  if (translation && primaryLanguageCode(translation.language) === target) {
    patch.translation = translation;
  }

  patch.isOriginalSuggestion = action === 'generate_original' || fields.is_original_suggestion === true;

  // Never accept an invented author from the model.
  if (
    patch.quote == null &&
    patch.translation == null &&
    patch.category == null &&
    patch.source == null &&
    !explanation &&
    warnings.length === 0
  ) {
    return { ok: false, reason: 'invalid_response' };
  }

  return {
    ok: true,
    domain: 'daily_quotes',
    patch,
    explanation:
      explanation ??
      (themes.length > 1 ? themes.slice(1).join(', ') : null),
    warnings,
    fieldExplanations: {},
    raw: payload,
  };
}

export function dailyDiscoveryFieldSuggestions(
  form: DailyDiscoveryFormState,
  patch: DailyDiscoveryAssistPatch,
  explanations: Partial<Record<DailyDiscoveryAssistFieldId, string>> = {},
): EditorialAssistFieldSuggestion[] {
  const fields: EditorialAssistFieldSuggestion[] = [];
  if (patch.title != null) {
    fields.push({
      id: 'title',
      current: form.title,
      suggested: patch.title,
      explanation: explanations.title ?? null,
      selected: patch.title !== form.title,
    });
  }
  if (patch.message != null) {
    fields.push({
      id: 'message',
      current: form.message,
      suggested: patch.message,
      explanation: explanations.message ?? null,
      selected: patch.message !== form.message,
    });
  }
  if (patch.question != null) {
    fields.push({
      id: 'question',
      current: form.question,
      suggested: patch.question,
      explanation: explanations.question ?? null,
      selected: patch.question !== form.question,
    });
  }
  if (patch.choice_1) {
    const current = choiceText(form.options[0].label, form.options[0].description);
    const suggested = choiceText(patch.choice_1.label, patch.choice_1.description);
    fields.push({
      id: 'choice_1',
      current,
      suggested,
      explanation: explanations.choice_1 ?? null,
      selected: suggested !== current,
    });
  }
  if (patch.choice_2) {
    const current = choiceText(form.options[1].label, form.options[1].description);
    const suggested = choiceText(patch.choice_2.label, patch.choice_2.description);
    fields.push({
      id: 'choice_2',
      current,
      suggested,
      explanation: explanations.choice_2 ?? null,
      selected: suggested !== current,
    });
  }
  if (patch.hint_1 != null) {
    fields.push({
      id: 'hint_1',
      current: form.options[0].target_hint,
      suggested: patch.hint_1,
      explanation: explanations.hint_1 ?? null,
      selected: patch.hint_1 !== form.options[0].target_hint,
    });
  }
  if (patch.hint_2 != null) {
    fields.push({
      id: 'hint_2',
      current: form.options[1].target_hint,
      suggested: patch.hint_2,
      explanation: explanations.hint_2 ?? null,
      selected: patch.hint_2 !== form.options[1].target_hint,
    });
  }
  return fields;
}

export function dailyQuotesFieldSuggestions(
  form: DailyQuoteFormState,
  patch: DailyQuotesAssistPatch,
  explanations: Partial<Record<DailyQuotesAssistFieldId, string>> = {},
  locale: 'en' | 'he' = primaryLanguageCode(form.language) === 'he' ? 'he' : 'en',
): EditorialAssistFieldSuggestion[] {
  const fields: EditorialAssistFieldSuggestion[] = [];
  if (patch.quote != null) {
    fields.push({
      id: 'quote',
      current: form.quote,
      suggested: patch.quote,
      explanation: explanations.quote ?? null,
      selected: patch.quote !== form.quote,
    });
  }
  if (patch.translation) {
    const companion = form.translations.find(
      (row) =>
        !patch.translation?.language ||
        primaryLanguageCode(row.language) === primaryLanguageCode(patch.translation.language),
    );
    fields.push({
      id: 'translation',
      current: companion?.quote ?? '',
      suggested: patch.translation.quote,
      explanation: explanations.translation ?? null,
      selected: (companion?.quote ?? '') !== patch.translation.quote,
    });
  }
  if (patch.category != null) {
    fields.push({
      id: 'category',
      current: categoryDisplayLabel(form.category, locale),
      suggested: categoryDisplayLabel(patch.category, locale),
      explanation: explanations.category ?? null,
      selected: patch.category !== form.category,
    });
  }
  if (patch.source != null) {
    fields.push({
      id: 'source',
      current: form.source,
      suggested: patch.source,
      explanation: explanations.source ?? null,
      selected: patch.source !== form.source,
    });
  }
  return fields;
}

export function applyDailyDiscoveryAssistPatch(
  form: DailyDiscoveryFormState,
  patch: DailyDiscoveryAssistPatch,
  selected: Iterable<string>,
): DailyDiscoveryFormState {
  const chosen = new Set(selected);
  const next: DailyDiscoveryFormState = {
    ...form,
    options: [{ ...form.options[0] }, { ...form.options[1] }],
  };
  if (chosen.has('title') && patch.title != null) next.title = patch.title;
  if (chosen.has('message') && patch.message != null) next.message = patch.message;
  if (chosen.has('question') && patch.question != null) next.question = patch.question;
  if (chosen.has('choice_1') && patch.choice_1) {
    next.options[0] = {
      ...next.options[0],
      label: patch.choice_1.label,
      description: patch.choice_1.description,
    };
  }
  if (chosen.has('choice_2') && patch.choice_2) {
    next.options[1] = {
      ...next.options[1],
      label: patch.choice_2.label,
      description: patch.choice_2.description,
    };
  }
  if (chosen.has('hint_1') && patch.hint_1 != null) {
    next.options[0] = { ...next.options[0], target_hint: patch.hint_1 };
  }
  if (chosen.has('hint_2') && patch.hint_2 != null) {
    next.options[1] = { ...next.options[1], target_hint: patch.hint_2 };
  }
  return next;
}

export function applyDailyQuotesAssistPatch(
  form: DailyQuoteFormState,
  patch: DailyQuotesAssistPatch,
  selected: Iterable<string>,
  fallbackTranslationLanguage: string,
): DailyQuoteFormState {
  const chosen = new Set(selected);
  const next: DailyQuoteFormState = {
    ...form,
    translations: form.translations.map((row) => ({ ...row })),
  };
  if (chosen.has('quote') && patch.quote != null) {
    next.quote = patch.quote;
  }
  if (chosen.has('category') && patch.category != null) next.category = patch.category;
  if (chosen.has('source') && patch.source != null) next.source = patch.source;
  if (chosen.has('translation') && patch.translation) {
    const language =
      primaryLanguageCode(patch.translation.language) ||
      primaryLanguageCode(fallbackTranslationLanguage);
    const index = next.translations.findIndex(
      (row) => primaryLanguageCode(row.language) === language,
    );
    if (language && language !== primaryLanguageCode(form.language)) {
      if (index >= 0) {
        next.translations[index] = {
          ...next.translations[index],
          quote: patch.translation.quote,
        };
      } else {
        next.translations.push({
          language,
          quote: patch.translation.quote,
          author: isInternalQuoteMarker(form.author) ? '' : form.author,
        });
      }
    }
  }
  return next;
}

/**
 * Undo only fields that still match the applied suggestion.
 * Later manual edits are left untouched.
 */
export function undoDailyDiscoveryAssistApply(
  current: DailyDiscoveryFormState,
  record: EditorialAssistApplyRecord<DailyDiscoveryFormState>,
): DailyDiscoveryFormState {
  const next: DailyDiscoveryFormState = {
    ...current,
    options: [{ ...current.options[0] }, { ...current.options[1] }],
  };
  if (current.title === record.after.title) next.title = record.before.title;
  if (current.message === record.after.message) next.message = record.before.message;
  if (current.question === record.after.question) next.question = record.before.question;
  if (
    current.options[0].label === record.after.options[0].label &&
    current.options[0].description === record.after.options[0].description
  ) {
    next.options[0] = {
      ...next.options[0],
      label: record.before.options[0].label,
      description: record.before.options[0].description,
    };
  }
  if (
    current.options[1].label === record.after.options[1].label &&
    current.options[1].description === record.after.options[1].description
  ) {
    next.options[1] = {
      ...next.options[1],
      label: record.before.options[1].label,
      description: record.before.options[1].description,
    };
  }
  if (current.options[0].target_hint === record.after.options[0].target_hint) {
    next.options[0] = {
      ...next.options[0],
      target_hint: record.before.options[0].target_hint,
    };
  }
  if (current.options[1].target_hint === record.after.options[1].target_hint) {
    next.options[1] = {
      ...next.options[1],
      target_hint: record.before.options[1].target_hint,
    };
  }
  return next;
}

export function undoDailyQuotesAssistApply(
  current: DailyQuoteFormState,
  record: EditorialAssistApplyRecord<DailyQuoteFormState>,
): DailyQuoteFormState {
  const next: DailyQuoteFormState = {
    ...current,
    translations: current.translations.map((row) => ({ ...row })),
  };
  if (current.quote === record.after.quote) next.quote = record.before.quote;
  if (current.author === record.after.author) next.author = record.before.author;
  if (current.category === record.after.category) next.category = record.before.category;
  if (current.source === record.after.source) next.source = record.before.source;
  next.translations = current.translations.flatMap((row) => {
    const code = primaryLanguageCode(row.language);
    const after = record.after.translations.find(
      (item) => primaryLanguageCode(item.language) === code,
    );
    const before = record.before.translations.find(
      (item) => primaryLanguageCode(item.language) === code,
    );
    if (after && !before && row.quote === after.quote && row.author === after.author) {
      return [];
    }
    if (after && before && row.quote === after.quote && row.author === after.author) {
      return [{ ...row, quote: before.quote, author: before.author }];
    }
    return [row];
  });
  return next;
}

export function translationTargetLanguage(contentLanguage: string): 'he' | 'en' {
  return primaryLanguageCode(contentLanguage) === 'en' ? 'he' : 'en';
}

export function dailyDiscoveryContentIsEmpty(form: DailyDiscoveryFormState): boolean {
  return (
    !form.title.trim() &&
    !form.message.trim() &&
    !form.question.trim() &&
    form.options.every((option) => !option.label.trim() && !option.description.trim())
  );
}

export function dailyQuotesContentIsEmpty(form: DailyQuoteFormState): boolean {
  return !form.quote.trim();
}

export function shouldClearAuthorForOriginalQuote(
  form: DailyQuoteFormState,
  patch: DailyQuotesAssistPatch,
  selected: Iterable<string>,
): boolean {
  void form;
  void patch;
  void selected;
  return false;
}
