import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_STUDIO_AI_ACCESS,
  classifyStudioAiFailure,
  createStudioAiRequestId,
  isStudioAiRequestId,
  parseStudioAiAccess,
  parseStudioAiUsage,
  studioAiAccessAllowsDomain,
  studioAiAvailableActions,
  studioAiErrorMessageKey,
} from '@/lib/api/studioAi';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { emptyFormState } from '@/lib/studio/dailyDiscoveryEditor';
import { emptyDailyQuoteForm } from '@/lib/studio/dailyQuotesEditor';
import {
  applyDailyDiscoveryAssistPatch,
  applyDailyQuotesAssistPatch,
  canShowEditorialAssistEntry,
  dailyDiscoveryAssistContext,
  dailyDiscoveryAssistSnapshot,
  dailyDiscoveryFieldSuggestions,
  dailyQuotesAssistContext,
  dailyQuotesAssistSnapshot,
  dailyQuotesFieldSuggestions,
  filterAssistActions,
  isEditorialAssistSuggestionStale,
  parseEditorialAssistSuggestion,
  shouldClearAuthorForOriginalQuote,
  undoDailyDiscoveryAssistApply,
  undoDailyQuotesAssistApply,
  DAILY_DISCOVERY_ASSIST_ACTIONS,
  DAILY_QUOTES_ASSIST_ACTIONS,
} from '@/lib/studio/editorialAssist';

const ACCESS_OK = {
  enabled: true,
  can_use: true,
  permitted_domains: ['daily_discovery', 'daily_quotes'],
  available_actions: {
    daily_discovery: [...DAILY_DISCOVERY_ASSIST_ACTIONS],
    daily_quotes: [...DAILY_QUOTES_ASSIST_ACTIONS],
  },
};

describe('studio AI access contract', () => {
  it('fails closed unless the Django access object is complete', () => {
    assert.deepEqual(parseStudioAiAccess(null), EMPTY_STUDIO_AI_ACCESS);
    assert.deepEqual(parseStudioAiAccess({}), EMPTY_STUDIO_AI_ACCESS);
    assert.deepEqual(parseStudioAiAccess({ enabled: true }), EMPTY_STUDIO_AI_ACCESS);
    assert.equal(parseStudioAiAccess({ ...ACCESS_OK, can_use: false }).available, false);
    assert.equal(parseStudioAiAccess(ACCESS_OK).available, true);
  });

  it('hides the assistant when bootstrap has no AI block', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
      },
    });
    assert.equal(parsed.enabled, true);
    assert.deepEqual(parsed.ai, EMPTY_STUDIO_AI_ACCESS);
  });

  it('does not grant AI from creator capabilities alone', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        is_studio_creator: true,
        capabilities: { guided_sessions: true, challenges: true, recipes: true },
        daily_discovery: { can_edit: true, can_publish: true },
      },
    });
    assert.equal(parsed.capabilities.guided_sessions, true);
    assert.equal(parsed.ai.available, false);
  });

  it('requires AI permission, domain permission, available actions, and a writable editor', () => {
    const access = parseStudioAiAccess({
      ...ACCESS_OK,
      permitted_domains: ['daily_discovery'],
      available_actions: { daily_discovery: ['improve_message'], daily_quotes: [] },
    });
    assert.equal(studioAiAccessAllowsDomain(access, 'daily_discovery'), true);
    assert.equal(studioAiAccessAllowsDomain(access, 'daily_quotes'), false);
    assert.deepEqual(studioAiAvailableActions(access, 'daily_discovery'), ['improve_message']);
    assert.deepEqual(
      filterAssistActions(DAILY_DISCOVERY_ASSIST_ACTIONS, studioAiAvailableActions(access, 'daily_discovery')),
      ['improve_message'],
    );
    assert.equal(
      canShowEditorialAssistEntry({
        domainCanEdit: true,
        editorWritable: true,
        aiAccessAllowsDomain: true,
      }),
      true,
    );
    assert.equal(
      canShowEditorialAssistEntry({
        domainCanEdit: true,
        editorWritable: false,
        aiAccessAllowsDomain: true,
      }),
      false,
    );
    assert.equal(
      canShowEditorialAssistEntry({
        domainCanEdit: false,
        editorWritable: true,
        aiAccessAllowsDomain: true,
      }),
      false,
    );
  });

  it('parses personal usage and ignores missing organization detail', () => {
    const usage = parseStudioAiUsage({
      personal: { daily_used: 6, daily_limit: 30, daily_remaining: 24 },
      budget: {
        monthly_budget_usd: '10.000000',
        remaining_usd: '9.986500',
      },
      organization: null,
    });
    assert.equal(usage.available, true);
    assert.equal(usage.personal?.dailyRemaining, 24);
    assert.equal(usage.dailyLimitReached, false);
    assert.equal(usage.monthlyBudgetReached, false);
    assert.equal(usage.organizationVisible, false);
    assert.equal(
      parseStudioAiUsage({
        personal: { daily_used: 30, daily_limit: 30, daily_remaining: 0 },
        organization: { spent_usd: '1.00' },
      }).organizationVisible,
      true,
    );
  });
});

describe('studio AI request and error contract', () => {
  it('creates a unique request id that matches the backend charset', () => {
    const first = createStudioAiRequestId();
    const second = createStudioAiRequestId();
    assert.equal(isStudioAiRequestId(first), true);
    assert.equal(isStudioAiRequestId(second), true);
    assert.notEqual(first, second);
  });

  it('maps every documented backend error code', () => {
    const codes = [
      ['ai_disabled', 503],
      ['ai_not_configured', 503],
      ['permission_denied', 403],
      ['domain_not_allowed', 403],
      ['action_not_allowed', 400],
      ['invalid_context', 400],
      ['daily_limit_reached', 429],
      ['monthly_budget_reached', 429],
      ['provider_timeout', 504],
      ['provider_rate_limited', 429],
      ['provider_unavailable', 503],
      ['invalid_provider_response', 502],
      ['duplicate_request', 409],
      ['request_in_progress', 409],
    ] as const;
    for (const [code, status] of codes) {
      const error = new StudioApiError('failed', status, { error: 'Human message', code });
      assert.equal(classifyStudioAiFailure(error), code);
      assert.equal(typeof studioAiErrorMessageKey(code), 'string');
    }
  });
});

describe('editorial assist mapping', () => {
  it('builds allowlisted Daily Discovery and Daily Quotes context', () => {
    const form = emptyFormState();
    form.title = 'Stay with the question';
    form.options[0].target = { kind: 'timer', practice_type: 'meditation', duration_seconds: 180 };
    const context = dailyDiscoveryAssistContext({ form, language: 'he' });
    assert.deepEqual(Object.keys(context).sort(), ['language', 'message', 'options', 'question', 'title']);
    assert.equal('month' in context, false);
    assert.equal('target' in (context.options as Array<Record<string, unknown>>)[0], false);

    const quote = emptyDailyQuoteForm();
    quote.author = 'Inigo';
    quote.source = 'Studio notebook';
    const quoteContext = dailyQuotesAssistContext(quote);
    assert.deepEqual(Object.keys(quoteContext).sort(), [
      'author',
      'category',
      'language',
      'pool_eligible',
      'quote',
      'source',
      'translations',
    ]);
  });

  it('maps Daily Discovery suggested_fields without touching practice targets', () => {
    const form = emptyFormState();
    form.options[0].target = { kind: 'timer', practice_type: 'meditation', duration_seconds: 180 };
    const parsed = parseEditorialAssistSuggestion(
      {
        suggestion_id: 'sai_1',
        suggested_fields: {
          title: 'Stay here',
          message: 'Stay with what is here.',
          question: 'What is already steady?',
          options: [
            { position: 1, label: 'Sit', description: 'Notice the breath.', target_hint: 'Three quiet minutes' },
            { position: 2, label: 'Walk', description: 'Feel the ground.', target_hint: 'A short slow walk' },
          ],
        },
        warnings: ['Keep the tone close to ordinary life.'],
      },
      'daily_discovery',
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.domain !== 'daily_discovery') return;
    const next = applyDailyDiscoveryAssistPatch(form, parsed.patch, [
      'title',
      'message',
      'question',
      'choice_1',
      'choice_2',
      'hint_1',
      'hint_2',
    ]);
    assert.equal(next.title, 'Stay here');
    assert.equal(next.message, 'Stay with what is here.');
    assert.equal(next.options[0].label, 'Sit');
    assert.equal(next.options[0].target_hint, 'Three quiet minutes');
    assert.deepEqual(next.options[0].target, form.options[0].target);
    const fields = dailyDiscoveryFieldSuggestions(form, parsed.patch);
    assert.deepEqual(
      fields.map((field) => field.id),
      ['title', 'message', 'question', 'choice_1', 'choice_2', 'hint_1', 'hint_2'],
    );
    assert.deepEqual(parsed.warnings, ['Keep the tone close to ordinary life.']);
  });

  it('does not apply invented authors and preserves existing attribution for original quotes', () => {
    const form = emptyDailyQuoteForm();
    form.author = 'Someone Famous';
    form.source = 'Studio notebook';
    const parsed = parseEditorialAssistSuggestion(
      {
        action: 'generate_original',
        suggested_fields: {
          quote: 'Uncertainty can be met without closing it.',
          author: 'Someone Famous',
          category: 'consciousness',
          source: 'Inigo original',
          is_original_suggestion: true,
        },
      },
      'daily_quotes',
      { action: 'generate_original', contentLanguage: 'he' },
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.domain !== 'daily_quotes') return;
    assert.equal(shouldClearAuthorForOriginalQuote(form, parsed.patch, ['quote']), false);
    const next = applyDailyQuotesAssistPatch(form, parsed.patch, ['quote'], 'en');
    assert.equal(next.quote, 'Uncertainty can be met without closing it.');
    assert.equal(next.author, 'Someone Famous');
    assert.equal(next.source, 'Studio notebook');
    assert.equal(next.category, form.category);
    const undone = undoDailyQuotesAssistApply(next, { before: form, after: next });
    assert.equal(undone.author, 'Someone Famous');
    const labels = dailyQuotesFieldSuggestions(
      form,
      { category: 'consciousness' },
      {},
      'he',
    );
    assert.equal(labels[0]?.current, 'חוכמה ושיעורי חיים');
    assert.equal(labels[0]?.suggested, 'תודעה ומודעות');
  });

  it('maps Daily Quotes translations and suggested themes from the Django payload', () => {
    const parsed = parseEditorialAssistSuggestion(
      {
        suggested_fields: {
          translations: [{ language: 'en', quote: 'Meet what is not yet known.', author: 'Invented' }],
          suggested_categories: ['love', 'wisdom'],
        },
      },
      'daily_quotes',
      { contentLanguage: 'he', action: 'translate' },
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.domain !== 'daily_quotes') return;
    assert.equal(parsed.patch.translation?.quote, 'Meet what is not yet known.');
    assert.equal(parsed.patch.category, undefined);
  });

  it('marks a suggestion stale after relevant fields change', () => {
    const form = emptyFormState();
    const snapshot = dailyDiscoveryAssistSnapshot(form);
    form.message = 'A later manual edit';
    assert.equal(isEditorialAssistSuggestionStale(snapshot, dailyDiscoveryAssistSnapshot(form)), true);
    const quote = emptyDailyQuoteForm();
    const quoteSnapshot = dailyQuotesAssistSnapshot(quote);
    quote.quote = 'Edited';
    assert.equal(isEditorialAssistSuggestionStale(quoteSnapshot, dailyQuotesAssistSnapshot(quote)), true);
  });

  it('undoes applied fields and keeps later manual edits', () => {
    const before = emptyFormState();
    before.message = 'Original message';
    const after = { ...before, message: 'Suggested message', question: 'Suggested question' };
    const current = { ...after, message: 'Manual edit after apply' };
    const undone = undoDailyDiscoveryAssistApply(current, { before, after });
    assert.equal(undone.message, 'Manual edit after apply');
    assert.equal(undone.question, '');

    const quoteBefore = emptyDailyQuoteForm();
    quoteBefore.quote = 'Original';
    const quoteAfter = { ...quoteBefore, quote: 'Suggested', category: 'love' };
    const quoteCurrent = { ...quoteAfter, quote: 'Manual quote' };
    const quoteUndone = undoDailyQuotesAssistApply(quoteCurrent, {
      before: quoteBefore,
      after: quoteAfter,
    });
    assert.equal(quoteUndone.quote, 'Manual quote');
    assert.equal(quoteUndone.category, quoteBefore.category);
  });

  it('rejects responses that cannot be mapped onto editor fields', () => {
    assert.equal(parseEditorialAssistSuggestion({ hello: true }, 'daily_discovery').ok, false);
    assert.equal(
      parseEditorialAssistSuggestion({ fields: { message: 'old contract' } }, 'daily_discovery').ok,
      false,
    );
    assert.equal(
      parseEditorialAssistSuggestion({ suggested_fields: { author: 'Invented' } }, 'daily_quotes').ok,
      false,
    );
  });
});
