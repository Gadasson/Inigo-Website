export type TaxonomyOption = {
  code: string;
  label: string;
  translationKey?: string;
};

export type PracticeTaxonomyOption = TaxonomyOption & {
  subCategories: TaxonomyOption[];
  /** Public authoring topics. Empty when the category has none. */
  libraryTopics: TaxonomyOption[];
  /** True when the backend included the additive `library_topics` field. */
  libraryTopicsPresent: boolean;
};

export type GuidedSessionTaxonomy = {
  practices: PracticeTaxonomyOption[];
  /** Fallback when API returns a flat focus list instead of per-practice sub_categories. */
  globalFocuses: TaxonomyOption[];
  /**
   * True when the taxonomy response includes public library topics.
   * Missing field means the older Studio contract, not an empty topic list.
   */
  libraryTopicsSupported: boolean;
};

export const EMPTY_GUIDED_SESSION_TAXONOMY: GuidedSessionTaxonomy = {
  practices: [],
  globalFocuses: [],
  libraryTopicsSupported: false,
};

/** Focus codes that map directly to the legacy `category` field. */
export const LEGACY_CATEGORY_FROM_FOCUS_CODES = new Set([
  'mindful-living',
  'nature-connection',
  'inner-journey',
  'stress-relief',
  'focus-concentration',
  'love',
]);

export function resolveHiddenLegacyCategory(focusCode: string): string {
  const normalized = focusCode.trim();
  if (!normalized) {
    return 'stress-relief';
  }
  return LEGACY_CATEGORY_FROM_FOCUS_CODES.has(normalized) ? normalized : 'stress-relief';
}

export function buildGuidedSessionTaxonomyPayload(practice: string, focus: string): {
  primary_category: string;
  sub_category_codes: string[];
  category: string;
} {
  const focusCode = focus.trim();
  return {
    primary_category: practice.trim(),
    sub_category_codes: focusCode ? [focusCode] : [],
    category: resolveHiddenLegacyCategory(focusCode),
  };
}

/** Create payload for the additive library-topic contract. Never sends sub_category_codes. */
export function buildLibraryTopicCreateFields(
  practice: string,
  libraryTopics: string[],
): {
  primary_category: string;
  category: string;
  library_topic_codes: string[];
} {
  return {
    primary_category: practice.trim(),
    category: 'stress-relief',
    library_topic_codes: uniqueCodes(libraryTopics),
  };
}

function normalizeTaxonomyOption(item: unknown): TaxonomyOption | null {
  if (typeof item === 'string' && item.trim()) {
    const code = item.trim();
    return { code, label: code };
  }

  if (!item || typeof item !== 'object') {
    return null;
  }

  const record = item as Record<string, unknown>;
  const rawCode =
    record.code ?? record.value ?? record.id ?? record.slug ?? record.primary_category;
  const rawLabel = record.label ?? record.name ?? record.title ?? rawCode;
  const rawTranslationKey = record.translation_key;

  if (typeof rawCode !== 'string' || !rawCode.trim()) {
    return null;
  }

  const code = rawCode.trim();
  const label =
    typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : code;
  const translationKey =
    typeof rawTranslationKey === 'string' && rawTranslationKey.trim()
      ? rawTranslationKey.trim()
      : undefined;

  return translationKey ? { code, label, translationKey } : { code, label };
}

function normalizeTaxonomyOptions(data: unknown): TaxonomyOption[] {
  if (!Array.isArray(data)) {
    return [];
  }

  return data
    .map(normalizeTaxonomyOption)
    .filter((option): option is TaxonomyOption => option !== null);
}

function pickTaxonomyList(
  record: Record<string, unknown>,
  keys: string[],
): TaxonomyOption[] {
  for (const key of keys) {
    const options = normalizeTaxonomyOptions(record[key]);
    if (options.length > 0) {
      return options;
    }
  }
  return [];
}

function hasOwnArray(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key) && Array.isArray(record[key]);
}

function normalizePracticeOption(item: unknown): PracticeTaxonomyOption | null {
  const base = normalizeTaxonomyOption(item);
  if (!base) {
    return null;
  }

  if (!item || typeof item !== 'object') {
    return {
      ...base,
      subCategories: [],
      libraryTopics: [],
      libraryTopicsPresent: false,
    };
  }

  const record = item as Record<string, unknown>;
  const subCategories = pickTaxonomyList(record, [
    'sub_categories',
    'sub_category_options',
    'sub_category_codes',
    'focuses',
    'focus_options',
  ]);
  const libraryTopicsPresent = hasOwnArray(record, 'library_topics');

  return {
    ...base,
    subCategories,
    libraryTopics: libraryTopicsPresent
      ? normalizeTaxonomyOptions(record.library_topics)
      : [],
    libraryTopicsPresent,
  };
}

function normalizePracticeOptions(data: unknown): PracticeTaxonomyOption[] {
  if (!Array.isArray(data)) {
    return [];
  }

  return data
    .map(normalizePracticeOption)
    .filter((option): option is PracticeTaxonomyOption => option !== null);
}

/** Normalizes backend taxonomy payloads without hardcoding option values. */
export function normalizeGuidedSessionTaxonomy(data: unknown): GuidedSessionTaxonomy {
  if (!data || typeof data !== 'object') {
    return EMPTY_GUIDED_SESSION_TAXONOMY;
  }

  const record = data as Record<string, unknown>;

  const practices = normalizePracticeOptions(
    record.practices ??
      record.primary_categories ??
      record.practice_types ??
      record.primary_category_options,
  );

  const globalFocuses = pickTaxonomyList(record, [
    'focuses',
    'focus_options',
    'sub_categories',
    'sub_category_options',
    'sub_category_codes',
  ]);

  return {
    practices,
    globalFocuses,
    libraryTopicsSupported: practices.some((practice) => practice.libraryTopicsPresent),
  };
}

/** Focus options for the selected practice (matched by code, e.g. "meditation"). */
export function getFocusOptionsForPractice(
  taxonomy: GuidedSessionTaxonomy | null,
  practiceCode: string,
): TaxonomyOption[] {
  const normalizedCode = practiceCode.trim();
  if (!taxonomy || !normalizedCode) {
    return [];
  }

  const practice = taxonomy.practices.find((item) => item.code === normalizedCode);
  if (practice && practice.subCategories.length > 0) {
    return practice.subCategories;
  }

  return taxonomy.globalFocuses;
}

/** Public library topics for the selected practice. Never falls back to internal focuses. */
export function getLibraryTopicsForPractice(
  taxonomy: GuidedSessionTaxonomy | null,
  practiceCode: string,
): TaxonomyOption[] {
  const normalizedCode = practiceCode.trim();
  if (!taxonomy?.libraryTopicsSupported || !normalizedCode) {
    return [];
  }

  return taxonomy.practices.find((item) => item.code === normalizedCode)?.libraryTopics ?? [];
}

export function uniqueCodes(codes: readonly string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const raw of codes) {
    const code = raw.trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    next.push(code);
  }
  return next;
}

export function libraryTopicsEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  const a = uniqueCodes(left);
  const b = uniqueCodes(right);
  if (a.length !== b.length) return false;
  return a.every((code, index) => code === b[index]);
}

/** Keep selected topics that still exist for the current category, in taxonomy order. */
export function visibleLibraryTopicsForCategory(
  selected: readonly string[],
  available: readonly TaxonomyOption[],
): string[] {
  const selectedSet = new Set(uniqueCodes(selected));
  return available.map((option) => option.code).filter((code) => selectedSet.has(code));
}

export function toggleLibraryTopic(
  selected: readonly string[],
  code: string,
  available: readonly TaxonomyOption[],
): string[] {
  const normalized = code.trim();
  if (!normalized) return visibleLibraryTopicsForCategory(selected, available);
  const current = new Set(visibleLibraryTopicsForCategory(selected, available));
  if (current.has(normalized)) {
    current.delete(normalized);
  } else if (available.some((option) => option.code === normalized)) {
    current.add(normalized);
  }
  return available.map((option) => option.code).filter((topic) => current.has(topic));
}

export function applyPracticeSelectionToForm<
  T extends { practice: string; focus: string },
>(form: T, practiceCode: string, taxonomy: GuidedSessionTaxonomy | null): T {
  const focusOptions = getFocusOptionsForPractice(taxonomy, practiceCode);
  const focusStillValid = focusOptions.some((option) => option.code === form.focus);

  return {
    ...form,
    practice: practiceCode,
    focus: focusStillValid ? form.focus : (focusOptions[0]?.code ?? ''),
  };
}

export function applyPrimaryCategorySelectionToForm<
  T extends { practice: string; libraryTopics: string[] },
>(
  form: T,
  practiceCode: string,
  taxonomy: GuidedSessionTaxonomy | null,
  rememberedTopics: readonly string[] | undefined,
): T {
  const available = getLibraryTopicsForPractice(taxonomy, practiceCode);
  const source = rememberedTopics ?? [];
  return {
    ...form,
    practice: practiceCode,
    libraryTopics: visibleLibraryTopicsForCategory(source, available),
  };
}

export function taxonomyOptionLabel(
  options: TaxonomyOption[],
  code: string,
): string {
  if (!code) return '—';
  return options.find((option) => option.code === code)?.label ?? code;
}

export function sessionHasLibraryTopicCodes(session: {
  library_topic_codes?: unknown;
}): session is { library_topic_codes: string[] } {
  return Array.isArray(session.library_topic_codes);
}

/** Public topics visible on a session. Missing field is not treated as empty. */
export function libraryTopicsFromSession(
  session: {
    library_topic_codes?: unknown;
    sub_categories?: string[];
    primary_category?: string;
  },
  taxonomy: GuidedSessionTaxonomy | null,
): { topics: string[]; known: boolean } {
  if (sessionHasLibraryTopicCodes(session)) {
    return {
      topics: uniqueCodes(
        session.library_topic_codes.filter((code) => typeof code === 'string'),
      ),
      known: true,
    };
  }

  if (!taxonomy?.libraryTopicsSupported) {
    return { topics: [], known: false };
  }

  const available = getLibraryTopicsForPractice(
    taxonomy,
    session.primary_category ?? '',
  );
  const assigned = uniqueCodes(session.sub_categories ?? []);
  return {
    topics: visibleLibraryTopicsForCategory(assigned, available),
    known: false,
  };
}
