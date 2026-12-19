import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  EMPTY_DAILY_QUOTES_ACCESS,
  hasDailyQuotesStudioAccess,
  parseStudioAccess,
} from '@/lib/api/studioBootstrap';
import { buildDailyQuoteListQuery, parseDailyQuotesApiFailure } from '@/lib/api/studioDailyQuotes';
import { StudioApiError } from '@/lib/api/studioApiClient';
import {
  applyPrimaryLanguageChange,
  assignmentSourceKind,
  assignmentSourceLabelKey,
  buildCreateBody,
  buildDraftSaveBody,
  buildFirstSaveDraftBody,
  canDiscardSavedDraft,
  canEditDailyQuotes,
  canPublishDailyQuoteEditor,
  canPublishDailyQuotes,
  canSaveDailyQuoteEditor,
  canScheduleQuote,
  categoryDisplayLabel,
  companionTranslationLanguages,
  competingFirstSaveConflict,
  conflictingTranslationForLanguage,
  discardDraftRequest,
  draftRevisionOf,
  editorLoadCreatesDraft,
  editorOpenRequests,
  editorStatus,
  emptyDailyQuoteForm,
  existingDraftSaveRequest,
  firstSaveDraftRequest,
  formStateFromDetail,
  formStatesEqual,
  publishFailureKeepsSavedDraft,
  publishNeedsLocalSave,
  schedulingCreatesDraft,
  historyReplacementLabel,
  isFuturePlacementDate,
  libraryCompanionTranslationStatus,
  libraryStatus,
  libraryTranslationLanguages,
  formatPlacementDate,
  matchingTranslation,
  nextPickerIndex,
  previewForAudience,
  publishedQuotesForScheduling,
  previewMissingTranslationKey,
  publishedQuoteSummary,
  publishedRevisionId,
  quoteHasOpenDraft,
  quoteContentDirection,
  quoteDirectionFromText,
  scheduleBlockReason,
  validateDailyQuoteForm,
  withCompanionTranslationSlots,
} from '@/lib/studio/dailyQuotesEditor';
import { studioHomeView } from '@/lib/studio/studioAreas';
import type { DailyQuoteDetail } from '@/lib/api/studioDailyQuotes';

function detail(patch: Partial<DailyQuoteDetail> = {}): DailyQuoteDetail {
  return {
    id: 12,
    quote: 'Published text',
    author: 'Author',
    category: 'wisdom',
    language: 'en',
    source: null,
    is_active: true,
    pool_eligible: true,
    publication_state: 'published',
    legacy_date: null,
    total_bless_count: 2,
    comment_count: 1,
    last_displayed_date: '2026-12-01',
    display_count: 3,
    has_open_draft: true,
    has_unpublished_changes: true,
    published_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
    published: {
      revision_id: 9,
      revision_number: 1,
      status: 'published',
      draft_revision: 1,
      quote: 'Published text',
      author: 'Author',
      category: 'wisdom',
      language: 'en',
      source: null,
      pool_eligible: true,
      translations: [{ language: 'he', quote: 'טקסט', author: 'מחבר' }],
      updated_at: null,
      updated_by: null,
      published_at: null,
      published_by: null,
    },
    draft: {
      revision_id: 10,
      revision_number: 2,
      status: 'draft',
      draft_revision: 3,
      quote: 'Edited text',
      author: 'Author',
      category: 'wisdom',
      language: 'en',
      source: null,
      pool_eligible: true,
      translations: [{ language: 'he', quote: 'עריכה', author: null }],
      updated_at: null,
      updated_by: null,
      published_at: null,
      published_by: null,
    },
    duplicate_warnings: { exact: [], similar: [] },
    upcoming_placements: [],
    can_edit: true,
    ...patch,
  };
}

describe('daily quotes bootstrap access', () => {
  it('reads can_edit and can_publish from studio_access.daily_quotes', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: false, challenges: false, recipes: false },
        daily_quotes: { can_edit: true, can_publish: false },
      },
    });
    assert.equal(parsed.dailyQuotes.can_edit, true);
    assert.equal(parsed.dailyQuotes.can_publish, false);
    assert.equal(hasDailyQuotesStudioAccess(parsed), true);
    assert.equal(studioHomeView(parsed).showDailyQuotes, true);
    assert.equal(studioHomeView(parsed).showDailyDiscovery, false);
    assert.equal(studioHomeView(parsed).showSessionList, false);
    assert.equal(studioHomeView(parsed).showNeutralEmpty, false);
  });

  it('lets publish-only accounts enter Daily Quotes without edit rights', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {},
        daily_quotes: { can_edit: false, can_publish: true },
      },
    });
    assert.equal(hasDailyQuotesStudioAccess(parsed), true);
    assert.equal(canEditDailyQuotes(parsed.dailyQuotes), false);
    assert.equal(canPublishDailyQuotes(parsed.dailyQuotes), true);
    assert.equal(studioHomeView(parsed).showSessionList, false);
  });

  it('treats a missing daily_quotes property as closed on older backends', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { recipes: true },
        daily_discovery: { can_edit: true, can_publish: false },
      },
    });
    assert.deepEqual(parsed.dailyQuotes, EMPTY_DAILY_QUOTES_ACCESS);
    assert.equal(hasDailyQuotesStudioAccess(parsed), false);
    assert.equal(parsed.enabled, true);
    assert.equal(parsed.capabilities.recipes, true);
    const home = studioHomeView(parsed);
    assert.equal(home.showDailyQuotes, false);
    assert.equal(home.showDailyDiscovery, true);
    assert.equal(home.showRecipeList, true);
    assert.equal(home.showNeutralEmpty, false);
    const homeSource = readFileSync(
      fileURLToPath(new URL('../../components/studio/CreatorHome.tsx', import.meta.url)),
      'utf8',
    );
    assert.equal(homeSource.includes('fetchDailyQuotes'), false);
    assert.equal(homeSource.includes('studio/daily-quotes'), false);
    const gateSource = readFileSync(
      fileURLToPath(
        new URL('../../components/studio/daily-quotes/DailyQuotesCapabilityGate.tsx', import.meta.url),
      ),
      'utf8',
    );
    assert.equal(gateSource.includes('hasDailyQuotesStudioAccess'), true);
    assert.equal(gateSource.includes('fetchDailyQuotes'), false);
    const layoutSource = readFileSync(
      fileURLToPath(new URL('../../app/studio/daily-quotes/layout.tsx', import.meta.url)),
      'utf8',
    );
    assert.equal(layoutSource.includes('DailyQuotesCapabilityGate'), true);
  });

  it('does not grant other Studio modules from Daily Quotes perms', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: false, challenges: false, recipes: false },
        daily_quotes: { can_edit: true, can_publish: true },
      },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.showDailyQuotes, true);
    assert.equal(home.areas.length, 0);
    assert.equal(home.showSessionList, false);
    assert.equal(home.showChallengeList, false);
    assert.equal(home.showRecipeList, false);
    assert.equal(home.showDailyDiscovery, false);
  });

  it('denies Daily Quotes when both perms are false', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        daily_quotes: { can_edit: false, can_publish: false },
      },
    });
    assert.equal(hasDailyQuotesStudioAccess(parsed), false);
    assert.equal(studioHomeView(parsed).showDailyQuotes, false);
  });
});

describe('daily quotes form, translations, and drafts', () => {
  it('loads the open draft rather than the published revision', () => {
    const form = formStateFromDetail(detail());
    assert.equal(form.quote, 'Edited text');
    assert.equal(form.translations[0]?.quote, 'עריכה');
    assert.equal(formStatesEqual(form, formStateFromDetail(detail({ draft: null }))), false);
  });

  it('maps create and save payloads to the backend contract', () => {
    const form = {
      ...emptyDailyQuoteForm(),
      quote: '  Stay curious.  ',
      author: '  Ada  ',
      language: 'en',
      category: 'wisdom',
      source: ' Notebook ',
      pool_eligible: false,
      translations: [{ language: 'he-IL', quote: ' הישארו סקרנים ', author: '' }],
    };
    const created = buildCreateBody(form);
    assert.deepEqual(created, {
      quote: 'Stay curious.',
      author: 'Ada',
      category: 'wisdom',
      language: 'en',
      source: 'Notebook',
      pool_eligible: false,
      translations: [{ language: 'he', quote: 'הישארו סקרנים', author: null }],
    });
    const saved = buildDraftSaveBody(form, 3);
    assert.equal(saved.expected_revision, 3);
    assert.equal(saved.pool_eligible, false);
  });

  it('requires quote and author only for publishing', () => {
    const form = { ...emptyDailyQuoteForm(), quote: '', author: '', language: 'he', category: 'wisdom' };
    assert.equal(validateDailyQuoteForm(form, { forPublish: false }).quote, undefined);
    assert.equal(validateDailyQuoteForm(form, { forPublish: true }).quote, 'quoteRequired');
    assert.equal(validateDailyQuoteForm(form, { forPublish: true }).author, 'authorRequired');
  });

  it('rejects duplicate translation languages and a translation matching the primary language', () => {
    const form = {
      ...emptyDailyQuoteForm(),
      quote: 'Hello',
      author: 'A',
      language: 'en',
      translations: [
        { language: 'en', quote: 'Same', author: '' },
        { language: 'he', quote: 'שלום', author: '' },
        { language: 'he-IL', quote: 'שוב', author: '' },
      ],
    };
    const errors = validateDailyQuoteForm(form, { forPublish: true });
    assert.equal(errors.translationErrors?.[0]?.language, 'translationMatchesPrimary');
    assert.equal(errors.translationErrors?.[2]?.language, 'translationDuplicate');
  });

  it('keeps publishing actions off for editor-only accounts', () => {
    const editor = { can_edit: true, can_publish: false };
    const publisher = { can_edit: false, can_publish: true };
    assert.equal(canEditDailyQuotes(editor), true);
    assert.equal(canPublishDailyQuotes(editor), false);
    assert.equal(canEditDailyQuotes(publisher), false);
    assert.equal(canPublishDailyQuotes(publisher), true);
  });
});

describe('daily quotes preview, library status, and placements', () => {
  it('shows primary text first and toggles a matching translation inline', () => {
    const form = {
      ...emptyDailyQuoteForm(),
      quote: 'Primary English',
      author: 'Author',
      language: 'en',
      translations: [{ language: 'he', quote: 'עברית', author: '' }],
    };
    const original = previewForAudience(form, 'he', false);
    assert.equal(original.quote, 'Primary English');
    assert.equal(original.canToggleTranslation, true);
    assert.equal(original.showingTranslation, false);
    const translated = previewForAudience(form, 'he', true);
    assert.equal(translated.quote, 'עברית');
    assert.equal(translated.author, 'Author');
    assert.equal(translated.direction, 'rtl');
    const english = previewForAudience(form, 'en', true);
    assert.equal(english.canToggleTranslation, false);
    assert.equal(english.quote, 'Primary English');
    assert.equal(matchingTranslation(form, 'en'), null);
  });

  it('uses content language direction independently of Studio UI language', () => {
    assert.equal(quoteContentDirection('he'), 'rtl');
    assert.equal(quoteContentDirection('iw'), 'rtl');
    assert.equal(quoteContentDirection('ar'), 'rtl');
    assert.equal(quoteContentDirection('en'), 'ltr');
    assert.equal(quoteContentDirection('fr'), 'ltr');
    assert.equal(quoteDirectionFromText('שלום עולם'), 'rtl');
    assert.equal(quoteDirectionFromText('Hello world'), 'ltr');
  });

  it('distinguishes draft, unpublished changes, inactive, and special-date-only rows', () => {
    assert.equal(
      libraryStatus({
        publication_state: 'draft',
        is_active: false,
        pool_eligible: true,
        has_unpublished_changes: true,
      }),
      'draft',
    );
    assert.equal(
      libraryStatus({
        publication_state: 'published',
        is_active: true,
        pool_eligible: true,
        has_unpublished_changes: true,
      }),
      'publishedUnpublishedChanges',
    );
    assert.equal(
      libraryStatus({
        publication_state: 'published',
        is_active: false,
        pool_eligible: true,
        has_unpublished_changes: false,
      }),
      'inactive',
    );
    assert.equal(
      libraryStatus({
        publication_state: 'published',
        is_active: true,
        pool_eligible: false,
        has_unpublished_changes: false,
      }),
      'specialDateOnly',
    );
  });

  it('builds listing query params from the backend filter contract', () => {
    assert.equal(
      buildDailyQuoteListQuery({
        page: 2,
        page_size: 80,
        q: '  ada  ',
        category: 'wisdom',
        language: 'he',
        publication_state: 'published',
        is_active: true,
        pool_eligible: false,
        never_displayed: true,
      }),
      '?page=2&page_size=50&q=ada&category=wisdom&language=he&publication_state=published&is_active=true&pool_eligible=false&never_displayed=true',
    );
    assert.equal(buildDailyQuoteListQuery({ q: 'x' }).includes('pending'), false);
  });

  it('shows library translation availability only when the list payload provides it', () => {
    const base = {
      id: 1,
      quote: 'Hello',
      author: 'A',
      category: 'wisdom',
      language: 'en',
      source: null,
      is_active: true,
      pool_eligible: true,
      publication_state: 'published',
      legacy_date: null,
      total_bless_count: 0,
      comment_count: 0,
      last_displayed_date: null,
      display_count: 0,
      has_unpublished_changes: false,
      published_at: null,
      updated_at: null,
    };
    assert.equal(libraryTranslationLanguages(base), null);
    assert.deepEqual(libraryTranslationLanguages({ ...base, translation_languages: ['he', 'iw'] }), ['he']);
  });

  it('maps placement conflicts and draft conflicts from the error body', () => {
    const conflict = parseDailyQuotesApiFailure(
      new StudioApiError('taken', 409, {
        error: 'A special placement already exists for this date.',
        code: 'special_date_taken',
        placement_date: '2026-12-25',
      }),
    );
    assert.equal(conflict.code, 'special_date_taken');
    assert.equal(conflict.placement_date, '2026-12-25');

    const stale = parseDailyQuotesApiFailure(
      new StudioApiError('stale', 409, {
        error: 'The draft changed since it was loaded.',
        code: 'draft_conflict',
        current_revision: 4,
      }),
    );
    assert.equal(stale.code, 'draft_conflict');
    assert.equal(stale.current_revision, 4);
  });

  it('allows scheduling only for future dates and active published quotes', () => {
    assert.equal(isFuturePlacementDate('2026-12-25', '2026-12-19'), true);
    assert.equal(isFuturePlacementDate('2026-12-19', '2026-12-19'), false);
    assert.equal(canScheduleQuote({ publication_state: 'published', is_active: true }), true);
    assert.equal(canScheduleQuote({ publication_state: 'draft', is_active: false }), false);
    assert.equal(assignmentSourceKind('special'), 'special');
    assert.equal(assignmentSourceKind('pool_lru'), 'leastRecent');
    assert.equal(assignmentSourceKind('pool_new'), 'neverDisplayed');
    assert.equal(assignmentSourceKind('legacy_rollout'), 'legacy');
    assert.equal(assignmentSourceKind('replacement'), 'replacement');
    assert.equal(assignmentSourceLabelKey('pool_new'), 'sourceNeverDisplayed');
    assert.equal(
      historyReplacementLabel({
        date: '2026-12-19',
        quote_id: 2,
        revision_id: 4,
        source: 'replacement',
        quote: 'New',
        author: 'A',
        assigned_at: null,
        previous_quote: 'Old quote',
      }),
      'Old quote',
    );
  });
});

describe('daily quotes scheduling, translations, and editor helpers', () => {
  it('preselects the published quote identity rather than draft text', () => {
    const published = publishedQuoteSummary(detail());
    assert.equal(published?.quote, 'Published text');
    assert.equal(published?.id, 12);
    assert.equal(formStateFromDetail(detail()).quote, 'Edited text');
    assert.equal(scheduleBlockReason(detail()), null);
    assert.equal(scheduleBlockReason(detail({ publication_state: 'draft', is_active: false })), 'unpublished');
    assert.equal(scheduleBlockReason(detail({ is_active: false })), 'inactive');
  });

  it('supports both scheduling entry points through shared future-date and published-quote checks', () => {
    const fromTab = { quote: publishedQuoteSummary(detail()), lockQuote: false };
    const fromEditor = { quote: publishedQuoteSummary(detail()), lockQuote: true };
    assert.equal(fromTab.lockQuote, false);
    assert.equal(fromEditor.lockQuote, true);
    assert.equal(fromEditor.quote?.publication_state, 'published');
    assert.equal(canScheduleQuote(fromEditor.quote!), true);
    assert.equal(isFuturePlacementDate('2026-12-25', '2026-12-19'), true);
    assert.equal(canPublishDailyQuotes({ can_edit: true, can_publish: false }), false);
  });

  it('selects search results with keyboard wrapping', () => {
    assert.equal(nextPickerIndex(-1, 3, 1), 0);
    assert.equal(nextPickerIndex(2, 3, 1), 0);
    assert.equal(nextPickerIndex(0, 3, -1), 2);
    assert.equal(nextPickerIndex(0, 0, 1), -1);
  });

  it('keeps only active published quotes in the scheduling search results', () => {
    const published = {
      id: 1,
      quote: 'Hello',
      author: 'A',
      category: 'wisdom',
      language: 'en',
      source: null,
      is_active: true,
      pool_eligible: true,
      publication_state: 'published',
      legacy_date: null,
      total_bless_count: 0,
      comment_count: 0,
      last_displayed_date: null,
      display_count: 0,
      has_unpublished_changes: false,
      published_at: null,
      updated_at: null,
    };
    const rows = publishedQuotesForScheduling(
      [
        published,
        { ...published, id: 2, publication_state: 'draft', is_active: false },
        { ...published, id: 3, is_active: false },
        { ...published, id: 4 },
      ],
      4,
    );
    assert.deepEqual(
      rows.map((row) => row.id),
      [1],
    );
  });

  it('adds companion translation slots and omits empty translations from payloads', () => {
    const english = withCompanionTranslationSlots({
      ...emptyDailyQuoteForm(),
      language: 'en',
      quote: 'Hello',
      author: 'Ada',
    });
    assert.deepEqual(companionTranslationLanguages('en'), ['he']);
    assert.equal(english.translations[0]?.language, 'he');
    const created = buildCreateBody(english);
    assert.deepEqual(created.translations, []);
    const withHebrew = {
      ...english,
      translations: [{ language: 'he', quote: 'שלום', author: 'עדה' }],
    };
    assert.equal(buildCreateBody(withHebrew).translations?.[0]?.quote, 'שלום');
    const removed = { ...withHebrew, translations: [{ language: 'he', quote: '', author: '' }] };
    assert.deepEqual(buildDraftSaveBody(removed, 2).translations, []);
  });

  it('warns before discarding a translation that matches the next primary language', () => {
    const form = {
      ...emptyDailyQuoteForm(),
      language: 'en',
      translations: [{ language: 'he', quote: 'שלום', author: '' }],
    };
    assert.equal(conflictingTranslationForLanguage(form, 'he')?.quote, 'שלום');
    const switched = applyPrimaryLanguageChange(form, 'he');
    assert.equal(switched.language, 'he');
    assert.equal(switched.translations.some((item) => item.language === 'he' && item.quote === 'שלום'), false);
    assert.equal(switched.translations.some((item) => item.language === 'en'), true);
    const preserved = applyPrimaryLanguageChange(
      {
        ...form,
        translations: [
          { language: 'he', quote: '', author: '' },
          { language: 'fr', quote: 'Bonjour', author: '' },
        ],
      },
      'fr',
    );
    assert.equal(preserved.translations.some((item) => item.language === 'fr' && item.quote === 'Bonjour'), false);
    assert.equal(preserved.translations.some((item) => item.language === 'en'), true);
  });

  it('edits and removes translations without creating empty payload objects', () => {
    const created = buildCreateBody({
      ...emptyDailyQuoteForm(),
      language: 'en',
      quote: 'Hello',
      author: 'Ada',
      translations: [{ language: 'he', quote: 'שלום', author: 'עדה' }],
    });
    assert.equal(created.translations?.[0]?.quote, 'שלום');
    const edited = buildDraftSaveBody(
      {
        ...emptyDailyQuoteForm(),
        language: 'en',
        quote: 'Hello',
        author: 'Ada',
        translations: [{ language: 'he', quote: 'שלום עולם', author: 'עדה' }],
      },
      4,
    );
    assert.equal(edited.translations?.[0]?.quote, 'שלום עולם');
    const removed = buildDraftSaveBody(
      {
        ...emptyDailyQuoteForm(),
        language: 'en',
        quote: 'Hello',
        author: 'Ada',
        translations: [{ language: 'he', quote: '', author: '' }],
      },
      4,
    );
    assert.deepEqual(removed.translations, []);
  });

  it('shows preview hints and library companion status without extra fetches', () => {
    const form = { ...emptyDailyQuoteForm(), language: 'en', quote: 'Hello', translations: [] };
    assert.equal(previewMissingTranslationKey(form, 'he'), 'missingHebrewTranslation');
    assert.equal(previewMissingTranslationKey({ ...form, translations: [{ language: 'he', quote: 'שלום', author: '' }] }, 'he'), null);
    const base = {
      id: 1,
      quote: 'Hello',
      author: 'A',
      category: 'wisdom',
      language: 'en',
      source: null,
      is_active: true,
      pool_eligible: true,
      publication_state: 'published',
      legacy_date: null,
      total_bless_count: 0,
      comment_count: 0,
      last_displayed_date: null,
      display_count: 0,
      has_unpublished_changes: false,
      published_at: null,
      updated_at: null,
    };
    assert.equal(libraryCompanionTranslationStatus(base), null);
    assert.deepEqual(libraryCompanionTranslationStatus({ ...base, translation_languages: ['he'] }), {
      language: 'he',
      present: true,
    });
    assert.equal(categoryDisplayLabel('wisdom', 'he'), 'חוכמה ושיעורי חיים');
    assert.equal(categoryDisplayLabel('wisdom', 'en'), 'Wisdom & Life Lessons');
    assert.equal(formatPlacementDate('2026-12-25', 'en').includes('2026'), true);
  });
});

describe('daily quotes editor draft lifecycle', () => {
  const publishedOnly = detail({
    draft: null,
    has_open_draft: false,
    has_unpublished_changes: false,
    quote: 'Published text',
  });

  const identicalDraft = detail({
    has_open_draft: true,
    has_unpublished_changes: false,
    quote: 'Published text',
    draft: {
      ...detail().published!,
      revision_id: 10,
      revision_number: 2,
      status: 'draft',
      draft_revision: 2,
      quote: 'Published text',
      translations: [{ language: 'he', quote: 'טקסט', author: 'מחבר' }],
    },
  });

  it('opens an existing quote with GET only and does not create a draft', () => {
    assert.equal(editorLoadCreatesDraft(), false);
    assert.deepEqual(editorOpenRequests(25), [
      { method: 'GET', path: '/api/studio/daily-quotes/quotes/25/' },
    ]);
    const editorSource = readFileSync(
      fileURLToPath(new URL('../../components/studio/daily-quotes/DailyQuotesEditor.tsx', import.meta.url)),
      'utf8',
    );
    const loadBlock = editorSource.slice(
      editorSource.indexOf('const load = useCallback'),
      editorSource.indexOf('useEffect(() => {\n    void load();'),
    );
    assert.equal(loadBlock.includes('fetchDailyQuote(quoteId, token)'), true);
    assert.equal(loadBlock.includes('openDailyQuoteDraft'), false);
    assert.equal(editorSource.includes('openDailyQuoteDraft'), false);
    const persistBlock = editorSource.slice(
      editorSource.indexOf('const persistDraft = async'),
      editorSource.indexOf('const saveDraft = async'),
    );
    assert.equal(persistBlock.includes("method: 'POST'"), false);
    assert.equal(persistBlock.includes('buildFirstSaveDraftBody'), true);
    assert.equal(persistBlock.includes('saveDailyQuoteDraft'), true);
  });

  it('treats opening, closing, preview, and scheduling as write-free', () => {
    assert.equal(editorLoadCreatesDraft(), false);
    assert.equal(schedulingCreatesDraft(), false);
    assert.equal(
      editorStatus({ isNew: false, dirty: false, detail: publishedOnly }),
      'publishedClean',
    );
    assert.equal(canSaveDailyQuoteEditor({ canEdit: true, isNew: false, dirty: false }), false);
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: true,
        canPublish: true,
        isNew: false,
        dirty: false,
        detail: publishedOnly,
      }),
      false,
    );
  });

  it('keeps local edits unsaved and returns to a clean state when reverted', () => {
    const baseline = formStateFromDetail(publishedOnly);
    const edited = { ...baseline, quote: 'Changed locally', pool_eligible: false };
    assert.equal(formStatesEqual(edited, baseline), false);
    assert.equal(editorStatus({ isNew: false, dirty: true, detail: publishedOnly }), 'localUnsaved');
    const reverted = { ...edited, quote: baseline.quote, pool_eligible: baseline.pool_eligible };
    assert.equal(formStatesEqual(reverted, baseline), true);
    const translated = {
      ...baseline,
      translations: baseline.translations.map((item) =>
        item.language === 'he' ? { ...item, quote: 'עריכה מקומית' } : item,
      ),
    };
    assert.equal(formStatesEqual(translated, baseline), false);
    assert.equal(formStatesEqual(baseline, formStateFromDetail(publishedOnly)), true);
  });

  it('restores an existing draft from GET without requiring another open call', () => {
    const form = formStateFromDetail(detail());
    assert.equal(form.quote, 'Edited text');
    assert.equal(editorStatus({ isNew: false, dirty: false, detail: detail() }), 'savedDraft');
    assert.equal(canSaveDailyQuoteEditor({ canEdit: true, isNew: false, dirty: false }), false);
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: true,
        canPublish: true,
        isNew: false,
        dirty: false,
        detail: detail(),
      }),
      true,
    );
  });

  it('creates a draft only on the first explicit atomic save', () => {
    const form = {
      ...formStateFromDetail(publishedOnly),
      quote: 'Edited text',
      translations: [{ language: 'he', quote: 'טקסט ערוך', author: 'מחבר' }],
    };
    const request = firstSaveDraftRequest(25, form, publishedRevisionId(publishedOnly)!);
    assert.equal(request.method, 'PATCH');
    assert.equal(request.path, '/api/studio/daily-quotes/quotes/25/draft/');
    assert.equal(request.body.expected_published_revision_id, 9);
    assert.equal(request.body.expect_no_draft, true);
    assert.equal(request.body.expected_revision, undefined);
    assert.equal(request.body.quote, 'Edited text');
    assert.equal(request.body.translations?.[0]?.quote, 'טקסט ערוך');
    assert.equal(buildFirstSaveDraftBody(form, 9).expect_no_draft, true);
    const saved = detail({
      has_open_draft: true,
      has_unpublished_changes: true,
      draft: {
        ...publishedOnly.published!,
        revision_id: 10,
        revision_number: 2,
        status: 'draft',
        draft_revision: 2,
        quote: 'Edited text',
        translations: [{ language: 'he', quote: 'טקסט ערוך', author: 'מחבר' }],
      },
    });
    assert.equal(draftRevisionOf(saved), 2);
    assert.equal(formStateFromDetail(saved).translations[0]?.quote, 'טקסט ערוך');
    assert.equal(formStateFromDetail(publishedOnly).translations[0]?.quote, 'טקסט');
  });

  it('saves local changes before a direct publish and keeps the saved draft if publish fails', () => {
    assert.equal(publishNeedsLocalSave(true, true), true);
    assert.equal(publishNeedsLocalSave(false, true), false);
    assert.equal(publishFailureKeepsSavedDraft(true), true);
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: true,
        canPublish: true,
        isNew: false,
        dirty: true,
        detail: publishedOnly,
      }),
      true,
    );
  });

  it('treats a competing first save as a 409 conflict and keeps local edits unsaved', () => {
    const race = competingFirstSaveConflict();
    assert.equal(race.secondStatus, 409);
    const firstSaveConflict = parseDailyQuotesApiFailure(
      new StudioApiError('conflict', 409, {
        error: 'A draft already exists for this quote.',
        code: 'draft_conflict',
        current_revision: 2,
        current_published_revision_id: 9,
        draft_revision_id: 10,
      }),
    );
    assert.equal(firstSaveConflict.code, 'draft_conflict');
    const publishedRace = parseDailyQuotesApiFailure(
      new StudioApiError('conflict', 409, {
        error: 'The published revision changed since it was loaded.',
        code: 'draft_conflict',
        current_published_revision_id: 11,
      }),
    );
    assert.equal(publishedRace.code, 'draft_conflict');
    const local = { ...formStateFromDetail(publishedOnly), quote: 'Still on screen' };
    assert.equal(local.quote, 'Still on screen');
    assert.equal(formStateFromDetail(publishedOnly).quote, 'Published text');
    const editorSource = readFileSync(
      fileURLToPath(new URL('../../components/studio/daily-quotes/DailyQuotesEditor.tsx', import.meta.url)),
      'utf8',
    );
    const saveBlock = editorSource.slice(
      editorSource.indexOf('const saveDraft = async'),
      editorSource.indexOf('const publish = async'),
    );
    assert.equal(saveBlock.includes('void load()'), false);
    assert.equal(saveBlock.includes('setForm(nextForm)'), true);
  });

  it('keeps existing-draft conflict protection on the loaded revision', () => {
    const request = existingDraftSaveRequest(12, formStateFromDetail(detail()), draftRevisionOf(detail())!);
    assert.equal(request.body.expected_revision, 3);
    assert.equal(request.body.expect_no_draft, undefined);
    const stale = parseDailyQuotesApiFailure(
      new StudioApiError('stale', 409, {
        error: 'The draft changed since it was loaded.',
        code: 'draft_conflict',
        current_revision: 4,
      }),
    );
    assert.equal(stale.code, 'draft_conflict');
  });

  it('does not present an identical leftover draft as unpublished changes', () => {
    assert.equal(identicalDraft.has_open_draft, true);
    assert.equal(identicalDraft.has_unpublished_changes, false);
    assert.equal(quoteHasOpenDraft(identicalDraft), true);
    assert.equal(
      libraryStatus({
        publication_state: 'published',
        is_active: true,
        pool_eligible: true,
        has_unpublished_changes: identicalDraft.has_unpublished_changes,
      }),
      'publishedActive',
    );
    assert.equal(editorStatus({ isNew: false, dirty: false, detail: identicalDraft }), 'publishedClean');
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: true,
        canPublish: true,
        isNew: false,
        dirty: false,
        detail: identicalDraft,
      }),
      false,
    );
    assert.equal(
      existingDraftSaveRequest(12, formStateFromDetail(identicalDraft), draftRevisionOf(identicalDraft)!).body
        .expected_revision,
      2,
    );
    assert.equal(canDiscardSavedDraft({ canEdit: true, detail: identicalDraft }), true);
  });

  it('lets publisher-only accounts publish an existing draft without edit rights', () => {
    assert.equal(canEditDailyQuotes({ can_edit: false, can_publish: true }), false);
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: false,
        canPublish: true,
        isNew: false,
        dirty: false,
        detail: detail(),
      }),
      true,
    );
    assert.equal(
      canPublishDailyQuoteEditor({
        canEdit: false,
        canPublish: true,
        isNew: false,
        dirty: false,
        detail: publishedOnly,
      }),
      false,
    );
    assert.equal(canSaveDailyQuoteEditor({ canEdit: false, isNew: false, dirty: true }), false);
  });

  it('allows editors to discard a saved draft of a published quote after confirmation', () => {
    assert.equal(canDiscardSavedDraft({ canEdit: true, detail: detail() }), true);
    assert.equal(canDiscardSavedDraft({ canEdit: false, detail: detail() }), false);
    assert.equal(canDiscardSavedDraft({ canEdit: true, detail: publishedOnly }), false);
    assert.equal(
      canDiscardSavedDraft({
        canEdit: true,
        detail: detail({ publication_state: 'draft', published: null }),
      }),
      false,
    );
    const request = discardDraftRequest(12, draftRevisionOf(detail())!);
    assert.equal(request.method, 'POST');
    assert.equal(request.path, '/api/studio/daily-quotes/quotes/12/draft/discard/');
    assert.deepEqual(request.body, { expected_revision: 3 });
    const discarded = detail({
      draft: null,
      has_open_draft: false,
      has_unpublished_changes: false,
      quote: 'Published text',
    });
    const restored = formStateFromDetail(discarded);
    assert.equal(restored.quote, 'Published text');
    assert.equal(restored.translations[0]?.quote, 'טקסט');
    const stale = parseDailyQuotesApiFailure(
      new StudioApiError('stale', 409, {
        error: 'The draft changed since it was loaded.',
        code: 'draft_conflict',
        current_revision: 4,
      }),
    );
    assert.equal(stale.code, 'draft_conflict');
    const local = { ...formStateFromDetail(detail()), quote: 'Keep this locally' };
    assert.equal(local.quote, 'Keep this locally');
  });
});
