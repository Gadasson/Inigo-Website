import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changeDiscoveryLibraryPublication,
  createDiscoveryLibraryEntry,
  fetchDailyDiscoveryCalendar,
  fetchDailyDiscoveryGuidedOptions,
  fetchDailyDiscoverySpecials,
  fetchDiscoveryLibrary,
  fetchDiscoveryLibraryEntry,
  fetchDiscoveryLibraryHistory,
  previewDiscoveryLibraryEntry,
  saveDiscoveryLibraryEntry,
  type DiscoveryLibraryChange,
  type DiscoveryLibraryDetail,
  type DiscoveryLibraryPreview,
  type DiscoveryLibraryPublication,
} from '@/lib/api/studioDailyDiscovery';
import { StudioApiError } from '@/lib/api/studioApiClient';
import {
  canPublishLibraryDraft, effectivePeriodStart, libraryDraftFromEntry, libraryEntryFromDraft,
  libraryFailure, libraryPublicationState, libraryTextLength, validateLibraryDraft,
} from '@/lib/studio/dailyDiscoveryLibrary';

describe('Daily Discovery Library authoring', () => {
  it('allows empty copy, periods and metadata in a draft', () => {
    const draft = libraryDraftFromEntry();
    assert.deepEqual(validateLibraryDraft(draft), []);
    assert.deepEqual(libraryEntryFromDraft(draft), {
      label: '', category: '', format: '', eligible_periods: [], editorial_reference: '',
      translations: { he: { headline: '', body: '', action: null }, en: { headline: '', body: '', action: null } },
    });
  });

  it('checks Unicode limits and reports the bilingual field path', () => {
    const draft = libraryDraftFromEntry();
    draft.category = 'Mindful walking';
    draft.translations.he.headline = '🌿'.repeat(120);
    draft.translations.en.body = 'a'.repeat(1001);
    assert.equal(libraryTextLength(draft.translations.he.headline), 120);
    assert.deepEqual(validateLibraryDraft(draft), [
      { field: 'category', code: 'category_slug' },
      { field: 'translations.en.body', code: 'text_too_long' },
    ]);
  });

  for (const action of ['meditation', 'walking', 'breathing'] as const) {
    it(`serializes the ${action} timer identically for both locales`, () => {
      const draft = libraryDraftFromEntry();
      draft.action = action;
      draft.minutes = '180';
      draft.translations.he.actionLabel = 'להתחיל';
      draft.translations.en.actionLabel = 'Start';
      const entry = libraryEntryFromDraft(draft);
      const target = { kind: 'timer', practice_type: action, duration_seconds: 10800 };
      assert.deepEqual(entry.translations.he.action, { label: 'להתחיל', target });
      assert.deepEqual(entry.translations.en.action, { label: 'Start', target });
      assert.deepEqual(libraryDraftFromEntry(entry), draft);
      draft.minutes = '1';
      assert.equal(validateLibraryDraft(draft).length, 0);
      assert.equal(libraryEntryFromDraft(draft).translations.en.action?.target.kind, 'timer');
      for (const invalid of ['', '0', '181', '1.5', '1e2']) {
        draft.minutes = invalid;
        assert.deepEqual(validateLibraryDraft(draft), [{ field: 'timer', code: 'timer_duration_invalid' }]);
      }
    });
  }

  it('validates and serializes localized guided IDs, gratitude, and no action', () => {
    const draft = libraryDraftFromEntry();
    draft.action = 'guided';
    draft.translations.he.guidedId = 'guided-he';
    assert.deepEqual(validateLibraryDraft(draft), [{ field: 'translations.en.action.target', code: 'guided_required' }]);
    draft.translations.en.guidedId = 'guided-en';
    assert.deepEqual(validateLibraryDraft(draft), []);
    const { he, en } = libraryEntryFromDraft(draft).translations;
    assert.deepEqual(he.action?.target, { kind: 'guided', guided_session_id: 'guided-he' });
    assert.deepEqual(en.action?.target, { kind: 'guided', guided_session_id: 'guided-en' });
    draft.action = 'gratitude';
    assert.deepEqual(libraryEntryFromDraft(draft).translations.en.action?.target, { kind: 'gratitude' });
    assert.deepEqual(libraryEntryFromDraft(draft).translations.he.action?.target, { kind: 'gratitude' });
    draft.action = 'none';
    assert.equal(libraryEntryFromDraft(draft).translations.he.action, null);
  });

  it('requires resolution if an existing draft contains mismatched actions', () => {
    const entry = libraryEntryFromDraft(libraryDraftFromEntry());
    entry.translations.he.action = { label: 'טיימר', target: { kind: 'timer', practice_type: 'walking', duration_seconds: 60 } };
    entry.translations.en.action = { label: 'Timer', target: { kind: 'timer', practice_type: 'walking', duration_seconds: 120 } };
    assert.deepEqual(validateLibraryDraft(libraryDraftFromEntry(entry)), [{ field: 'translations', code: 'action_mismatch' }]);
  });

  it('only allows publication of the checked, unchanged revision with publisher access', () => {
    const detail: DiscoveryLibraryDetail = {
      discovery_id: 'dsc_test', external_id: null, revision: 4, has_draft: true,
      access: { can_edit: false, can_publish: true },
      version_ids: { he: 21, en: 22 },
      entry: libraryEntryFromDraft(libraryDraftFromEntry()),
    };
    const preview: DiscoveryLibraryPreview = { ...detail, ready_to_publish: true, problems: [] };
    assert.equal(canPublishLibraryDraft(detail, preview, false), true);
    assert.equal(canPublishLibraryDraft(detail, preview, true), false);
    assert.equal(canPublishLibraryDraft(detail, null, false), false);
    assert.equal(canPublishLibraryDraft(detail, { ...preview, ready_to_publish: false }, false), false);
    assert.equal(canPublishLibraryDraft(detail, { ...preview, revision: 3 }, false), false);
    assert.equal(canPublishLibraryDraft(detail, { ...preview, discovery_id: 'other' }, false), false);
    assert.equal(canPublishLibraryDraft({ ...detail, has_draft: false }, preview, false), false);
    assert.equal(canPublishLibraryDraft({ ...detail, access: { can_edit: true, can_publish: false } }, preview, false), false);
  });

  it('maps backend failures and locale-specific publication validation', () => {
    assert.equal(libraryFailure(new StudioApiError('stale', 409, { code: 'draft_conflict', current_revision: 9 })).key, 'conflict');
    assert.equal(libraryFailure(new StudioApiError('withdrawn', 409, { code: 'publication_withdrawn' })).key, 'withdrawnError');
    assert.equal(libraryFailure(new StudioApiError('denied', 403, null)).key, 'permissionDenied');
    assert.equal(libraryFailure(new StudioApiError('missing', 404, null)).key, 'notFound');
    assert.equal(libraryFailure(new TypeError('offline')).key, 'requestError');
    assert.deepEqual(libraryFailure(new StudioApiError('validation', 400, {
      code: 'validation_failed', language: 'he',
      problems: [{ scope: 'option', field: 'target', code: 'guided_not_playable' }],
    })), {
      key: 'validationError',
      problems: [{ scope: 'option', field: 'translations.he.action.target', code: 'guided_not_playable' }],
    });
  });
});

describe('Daily Discovery Library publication schedule', () => {
  const row = (publication_id: number, kind: DiscoveryLibraryPublication['kind'], key: string | null): DiscoveryLibraryPublication =>
    ({ publication_id, kind, effective_period_key: key, created_at: '', actor_id: null,
      metadata: {}, version_ids: { he: null, en: null } });

  it('distinguishes scheduled deactivation and restoration from the effective publication', () => {
    const publish = row(1, 'publish', '2027-01-01:night');
    const deactivate = row(2, 'deactivate', '2027-01-02:morning');
    const restore = row(3, 'restore', '2027-01-02:midday');
    const history = [restore, deactivate, publish];
    const morning = effectivePeriodStart('2027-01-02:morning');
    assert.equal(morning, Date.parse('2027-01-01T15:00:00Z'));
    assert.equal(libraryPublicationState(history, morning - 1).latest, restore);
    assert.equal(libraryPublicationState(history, morning - 1).effective, publish);
    assert.equal(libraryPublicationState(history, morning).effective, deactivate);
    assert.equal(libraryPublicationState(history, effectivePeriodStart('2027-01-02:midday')).effective, restore);
  });

  it('handles immediate withdrawals and a later reviewed publication', () => {
    const now = effectivePeriodStart('2027-01-01:evening');
    const publish = row(1, 'publish', '2027-01-01:morning');
    const scheduled = row(2, 'restore', '2027-01-01:night');
    const withdraw = row(3, 'withdraw', null);
    const reviewed = row(4, 'publish', '2027-01-01:night');
    assert.equal(libraryPublicationState([withdraw, scheduled, publish], now).effective, withdraw);
    assert.equal(libraryPublicationState([reviewed, withdraw, scheduled, publish], now).withdrawalId, 3);
    assert.equal(libraryPublicationState([reviewed, withdraw, scheduled, publish], now).effective, withdraw);
    assert.equal(libraryPublicationState([reviewed, withdraw, scheduled, publish], effectivePeriodStart('2027-01-01:night')).effective, reviewed);
  });
});

describe('Daily Discovery Library Studio API', () => {
  it('uses the documented filters and revisioned routes without changing existing endpoints', async (context) => {
    const fetchMock = context.mock.method(globalThis, 'fetch', async () =>
      new Response('{}', { headers: { 'content-type': 'application/json' } }));
    const token = 'mock-id-token';
    const id = 'dsc/test';
    const entry = libraryEntryFromDraft(libraryDraftFromEntry());
    const changes: DiscoveryLibraryChange[] = [
      { kind: 'publish' }, { kind: 'restore', publication_id: 21 }, { kind: 'deactivate' },
      { kind: 'withdraw', reason: 'Incorrect claim' },
    ];
    await fetchDiscoveryLibrary(3, {
      search: '  quiet & calm ', category: 'mindful-walking', content_format: 'reflective', period: 'night',
      publication: 'published', translation_readiness: 'incomplete',
    }, token);
    await fetchDiscoveryLibrary(1, {
      search: '', category: '', content_format: '', period: '', publication: '', translation_readiness: '',
    }, token);
    await createDiscoveryLibraryEntry(entry, token);
    await fetchDiscoveryLibraryEntry(id, token);
    await saveDiscoveryLibraryEntry(id, 5, entry, token);
    await previewDiscoveryLibraryEntry(id, token);
    await fetchDiscoveryLibraryHistory(id, 2, token);
    for (const change of changes) await changeDiscoveryLibraryPublication(id, 5, change, token);
    for (const language of ['he', 'en'] as const) {
      await fetchDailyDiscoveryGuidedOptions({ language, q: 'session', limit: 50 }, token);
    }
    await fetchDailyDiscoveryCalendar({ month: 1, language: 'he' }, token);
    await fetchDailyDiscoverySpecials({ language: 'en' }, token);
    await assert.rejects(fetchDiscoveryLibraryEntry(id, null), { status: 401 });

    const calls = fetchMock.mock.calls.map(({ arguments: [url, init] }) => {
      assert(typeof url === 'string' && init);
      const { pathname, searchParams } = new URL(url);
      assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer mock-id-token');
      return {
        path: pathname.replace('/api/studio/daily-discovery/', ''),
        method: init.method, query: Object.fromEntries(searchParams),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
    });
    const get = (path: string, query = {}) => ({ path, method: 'GET', query, body: undefined });
    const write = (path: string, method: string, body: object) => ({ path, method, query: {}, body });
    assert.deepEqual(calls, [
      get('library/', { page: '3', search: 'quiet & calm', category: 'mindful-walking', content_format: 'reflective',
        period: 'night', publication: 'published', translation_readiness: 'incomplete' }),
      get('library/', { page: '1' }),
      write('library/', 'POST', entry),
      get('library/dsc%2Ftest/'),
      write('library/dsc%2Ftest/', 'PUT', { expected_revision: 5, entry }),
      get('library/dsc%2Ftest/preview/'),
      get('library/dsc%2Ftest/history/', { page: '2' }),
      ...changes.map(({ kind, ...body }) => write(`library/dsc%2Ftest/${kind}/`, 'POST', { expected_revision: 5, ...body })),
      get('guided-options/', { language: 'he', q: 'session', limit: '50' }),
      get('guided-options/', { language: 'en', q: 'session', limit: '50' }),
      get('calendar/', { month: '1', language: 'he' }),
      get('special/', { language: 'en' }),
    ]);
  });
});
