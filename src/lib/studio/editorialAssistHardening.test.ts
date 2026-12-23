import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  EMPTY_STUDIO_AI_ACCESS,
  STUDIO_AI_ERROR_CODES,
  classifyStudioAiFailure,
  parseStudioAiAccess,
  parseStudioAiUsage,
  resolveStudioAiAccessRefresh,
  studioAiErrorMessageKey,
  studioAiUsageBlocksGeneration,
} from '@/lib/api/studioAi';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { emptyFormState } from '@/lib/studio/dailyDiscoveryEditor';
import { emptyDailyQuoteForm } from '@/lib/studio/dailyQuotesEditor';
import {
  applyDailyDiscoveryAssistPatch,
  applyDailyQuotesAssistPatch,
  dailyDiscoveryAssistContext,
  dailyDiscoveryAssistRequestLanguage,
  dailyDiscoveryAssistSnapshot,
  dailyQuotesAssistContext,
  dailyQuotesAssistRequestLanguage,
  isEditorialAssistSuggestionStale,
  parseEditorialAssistSuggestion,
  undoDailyDiscoveryAssistApply,
  undoDailyQuotesAssistApply,
} from '@/lib/studio/editorialAssist';
import {
  assistEditorIdentityKey,
  createAssistRequestLifecycle,
  discoveryDestinationCanApply,
  discoveryDestinationCanCreateDraft,
  discoveryTranslationNeedsReplacementConfirm,
  isSupportedAssistLanguage,
  quoteTranslationReplacementNeeded,
} from '@/lib/studio/editorialAssistLifecycle';

const ACCESS_OK = {
  enabled: true,
  can_use: true,
  permitted_domains: ['daily_discovery', 'daily_quotes'],
  available_actions: {
    daily_discovery: ['translate'],
    daily_quotes: ['translate'],
  },
};

describe('Phase 6J Studio AI hardening', () => {
  it('sends the destination language for Daily Discovery translation in both directions', () => {
    const source = emptyFormState();
    source.title = 'מקור';
    source.message = 'מסר';
    assert.equal(dailyDiscoveryAssistRequestLanguage('translate', 'he'), 'en');
    assert.equal(dailyDiscoveryAssistRequestLanguage('translate', 'en'), 'he');
    assert.equal(dailyDiscoveryAssistRequestLanguage('improve_message', 'he'), 'he');
    const context = dailyDiscoveryAssistContext({ form: source, language: 'he' });
    assert.equal(context.language, 'he');
    assert.equal(context.title, 'מקור');
    assert.equal('target' in (context.options as Array<Record<string, unknown>>)[0], false);
  });

  it('applies Daily Discovery translation into the destination draft and keeps destination targets', () => {
    const destination = emptyFormState();
    destination.title = 'Existing English';
    destination.options[0].target = { kind: 'timer', practice_type: 'walking', duration_seconds: 300 };
    destination.options[0].fallback = { kind: 'gratitude' };
    destination.options[0].position = 1;
    const next = applyDailyDiscoveryAssistPatch(
      destination,
      {
        title: 'Translated title',
        message: 'Translated message',
        question: 'Translated question',
        choice_1: { label: 'Walk', description: 'Slowly' },
        choice_2: { label: 'Sit', description: 'Quietly' },
        hint_1: 'Hint',
      },
      ['title', 'message', 'question', 'choice_1', 'choice_2', 'hint_1'],
    );
    assert.equal(next.title, 'Translated title');
    assert.deepEqual(next.options[0].target, destination.options[0].target);
    assert.deepEqual(next.options[0].fallback, destination.options[0].fallback);
    assert.equal(next.options[0].position, destination.options[0].position);
    assert.equal(next.options[1].target.kind, destination.options[1].target.kind);

    const populated = {
      language: 'en' as const,
      status: 'draft' as const,
      canEdit: true,
      dirty: false,
      form: destination,
      versionId: 4,
      revision: 2,
    };
    assert.equal(discoveryTranslationNeedsReplacementConfirm(populated), true);
    assert.equal(discoveryDestinationCanApply(populated), true);
    assert.equal(
      discoveryDestinationCanApply({ ...populated, status: 'published' }),
      false,
    );
    assert.equal(
      discoveryDestinationCanCreateDraft({ ...populated, status: 'published' }),
      true,
    );
    assert.equal(
      discoveryDestinationCanCreateDraft({ ...populated, status: 'missing', form: emptyFormState() }),
      true,
    );
    assert.equal(
      discoveryDestinationCanApply({ ...populated, status: 'unavailable', form: null }),
      false,
    );
    assert.equal(
      discoveryTranslationNeedsReplacementConfirm({
        ...populated,
        form: emptyFormState(),
        dirty: false,
      }),
      false,
    );
  });

  it('sends the destination language for Daily Quotes translation', () => {
    assert.equal(dailyQuotesAssistRequestLanguage('translate', 'he'), 'en');
    assert.equal(dailyQuotesAssistRequestLanguage('translate', 'en'), 'he');
    assert.equal(dailyQuotesAssistRequestLanguage('improve_wording', 'he'), 'he');
    assert.equal(dailyQuotesAssistRequestLanguage('translate', 'ar'), null);
    assert.equal(isSupportedAssistLanguage('ar'), false);
    assert.equal(isSupportedAssistLanguage('he'), true);
  });

  it('excludes unsupported quote translations from AI context and keeps them in editor state', () => {
    const form = emptyDailyQuoteForm();
    form.language = 'he';
    form.quote = 'מקור';
    form.translations = [
      { language: 'en', quote: 'Existing English', author: 'Inigo' },
      { language: 'ar', quote: 'عربي', author: 'Inigo' },
    ];
    const before = structuredClone(form);
    const context = dailyQuotesAssistContext(form);
    assert.deepEqual(context.translations, [{ language: 'en', quote: 'Existing English', author: 'Inigo' }]);
    assert.deepEqual(form, before);
    assert.equal(form.translations.length, 2);
  });

  it('applies a quote translation only to the destination translation row', () => {
    const form = emptyDailyQuoteForm();
    form.language = 'he';
    form.quote = 'מקור';
    form.author = 'Inigo';
    form.source = 'Notebook';
    form.translations = [
      { language: 'ar', quote: 'عربي', author: 'Keep' },
      { language: 'en', quote: '', author: '' },
    ];
    const parsed = parseEditorialAssistSuggestion(
      {
        suggested_fields: {
          quote: 'Do not use this as the source quote',
          author: 'Invented',
          source: 'original_suggestion',
          translations: [{ language: 'en', quote: 'English translation', author: 'Invented' }],
        },
      },
      'daily_quotes',
      { contentLanguage: 'he', action: 'translate' },
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.domain !== 'daily_quotes') return;
    assert.equal(parsed.patch.quote, undefined);
    assert.equal(parsed.patch.translation?.language, 'en');
    const next = applyDailyQuotesAssistPatch(form, parsed.patch, ['translation'], 'en');
    assert.equal(next.quote, 'מקור');
    assert.equal(next.author, 'Inigo');
    assert.equal(next.source, 'Notebook');
    assert.equal(next.translations[1].quote, 'English translation');
    assert.equal(next.translations[1].author, '');
    assert.deepEqual(next.translations[0], form.translations[0]);
    assert.equal(quoteTranslationReplacementNeeded(form, 'en', ''), false);
    form.translations[1].quote = 'Human English';
    assert.equal(quoteTranslationReplacementNeeded(form, 'en', ''), true);
  });

  it('does not offer the internal original-suggestion marker as source', () => {
    const form = emptyDailyQuoteForm();
    form.quote = 'Existing';
    form.source = 'A real notebook';
    const parsed = parseEditorialAssistSuggestion(
      {
        suggested_fields: {
          quote: 'A new original sentence.',
          author: '',
          source: 'original_suggestion',
          is_original_suggestion: true,
        },
        explanation: 'Original.',
      },
      'daily_quotes',
      { contentLanguage: 'he', action: 'generate_original' },
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.domain !== 'daily_quotes') return;
    assert.equal(parsed.patch.source, undefined);
    assert.equal(parsed.patch.isOriginalSuggestion, true);
    const next = applyDailyQuotesAssistPatch(form, parsed.patch, ['quote', 'source'], 'en');
    assert.equal(next.source, 'A real notebook');
    assert.equal(next.author, '');
  });

  it('closes, reopens, and ignores stale suggestion responses', () => {
    const lifecycle = createAssistRequestLifecycle();
    const first = lifecycle.start();
    assert.ok(first);
    assert.equal(lifecycle.start(), null);
    lifecycle.cancel();
    assert.equal(lifecycle.busy, false);
    assert.equal(lifecycle.accepts(first), false);
    const second = lifecycle.start();
    assert.ok(second);
    assert.equal(lifecycle.accepts(first), false);
    assert.equal(lifecycle.accepts(second), true);
    assert.equal(lifecycle.finish(first), false);
    assert.equal(lifecycle.busy, true);
    assert.equal(lifecycle.finish(second), true);
    assert.equal(lifecycle.busy, false);
  });

  it('isolates identical empty Hebrew and English discovery forms by editor identity', () => {
    const he = assistEditorIdentityKey({
      domain: 'daily_discovery',
      recordId: 'day:1',
      sourceLanguage: 'he',
      destinationLanguage: 'en',
      versionId: '1',
      revision: '1',
    });
    const en = assistEditorIdentityKey({
      domain: 'daily_discovery',
      recordId: 'day:1',
      sourceLanguage: 'en',
      destinationLanguage: 'he',
      versionId: '2',
      revision: '1',
    });
    const empty = emptyFormState();
    const heSnapshot = JSON.stringify({ identity: `${he}|active:he`, source: dailyDiscoveryAssistSnapshot(empty) });
    const enSnapshot = JSON.stringify({ identity: `${en}|active:en`, source: dailyDiscoveryAssistSnapshot(empty) });
    assert.notEqual(he, en);
    assert.equal(isEditorialAssistSuggestionStale(heSnapshot, enSnapshot), true);

    const edited = emptyFormState();
    edited.message = 'Later human edit';
    assert.equal(
      isEditorialAssistSuggestionStale(dailyDiscoveryAssistSnapshot(empty), dailyDiscoveryAssistSnapshot(edited)),
      true,
    );
    const otherRecord = assistEditorIdentityKey({
      domain: 'daily_discovery',
      recordId: 'day:2',
      sourceLanguage: 'he',
      destinationLanguage: 'en',
      versionId: '1',
      revision: '1',
    });
    assert.notEqual(he, otherRecord);
  });

  it('undoes a newly created quote translation and keeps later human edits', () => {
    const before = emptyDailyQuoteForm();
    before.quote = 'Source';
    before.translations = [];
    const after = applyDailyQuotesAssistPatch(
      before,
      { translation: { language: 'en', quote: 'Translated' } },
      ['translation'],
      'en',
    );
    assert.equal(after.translations.length, 1);
    const undone = undoDailyQuotesAssistApply(after, { before, after });
    assert.equal(undone.translations.length, 0);

    const editedLater = {
      ...after,
      translations: [{ language: 'en', quote: 'Human later', author: '' }],
    };
    const kept = undoDailyQuotesAssistApply(editedLater, { before, after });
    assert.equal(kept.translations[0].quote, 'Human later');

    const discoveryBefore = emptyFormState();
    discoveryBefore.title = '';
    discoveryBefore.options[0].target = { kind: 'gratitude' };
    const discoveryAfter = applyDailyDiscoveryAssistPatch(discoveryBefore, { title: 'Applied' }, ['title']);
    const human = { ...discoveryAfter, message: 'Human message' };
    const restored = undoDailyDiscoveryAssistApply(human, { before: discoveryBefore, after: discoveryAfter });
    assert.equal(restored.title, '');
    assert.equal(restored.message, 'Human message');
    assert.equal(restored.options[0].target.kind, 'gratitude');
  });

  it('maps every supported backend error and keeps provider quota distinct from the daily allowance', () => {
    const expected: Record<string, string> = {
      ai_disabled: 'errorAiDisabled',
      ai_not_configured: 'errorAiNotConfigured',
      permission_denied: 'errorPermissionDenied',
      domain_not_allowed: 'errorDomainNotAllowed',
      action_not_allowed: 'errorActionNotAllowed',
      invalid_context: 'errorInvalidContext',
      daily_limit_reached: 'errorDailyLimit',
      monthly_budget_reached: 'errorMonthlyBudget',
      provider_timeout: 'errorProviderTimeout',
      provider_rate_limited: 'errorProviderRateLimited',
      provider_unavailable: 'errorProviderUnavailable',
      provider_authentication_failed: 'errorProviderAuthentication',
      provider_permission_denied: 'errorProviderPermission',
      provider_invalid_project: 'errorProviderInvalidProject',
      provider_invalid_request: 'errorProviderInvalidRequest',
      provider_quota_exhausted: 'errorProviderQuota',
      invalid_provider_response: 'errorInvalidResponse',
      duplicate_request: 'errorDuplicateRequest',
      request_in_progress: 'errorRequestInProgress',
    };
    for (const code of STUDIO_AI_ERROR_CODES) {
      const kind = classifyStudioAiFailure(
        new StudioApiError('provider detail sk-secret', 500, { error: 'raw provider', code }),
      );
      assert.equal(kind, code);
      assert.equal(studioAiErrorMessageKey(kind), expected[code]);
    }
    assert.equal(STUDIO_AI_ERROR_CODES.length, 19);
    const he = JSON.parse(readFileSync('messages/studio.he.json', 'utf8')).editorialAssist;
    const en = JSON.parse(readFileSync('messages/studio.en.json', 'utf8')).editorialAssist;
    for (const key of Object.values(expected)) {
      assert.equal(typeof he[key], 'string');
      assert.equal(typeof en[key], 'string');
      assert.equal(String(en[key]).includes('sk-'), false);
    }
  });

  it('blocks generation when the shared monthly budget is exhausted', () => {
    const usage = parseStudioAiUsage({
      personal: { daily_used: 2, daily_limit: 30, daily_remaining: 28 },
      budget: {
        monthly_budget_usd: '10.000000',
        spent_usd: '10.000000',
        reserved_usd: '0.000000',
        remaining_usd: '0.000000',
        warning: 'budget_80',
      },
      organization: null,
    });
    assert.equal(usage.monthlyBudgetReached, true);
    assert.equal(usage.budget?.warning, 'budget_80');
    assert.equal(studioAiUsageBlocksGeneration(usage), true);
    assert.equal(usage.organizationVisible, false);
  });

  it('fails closed when dedicated access refresh fails or is revoked', () => {
    const granted = parseStudioAiAccess(ACCESS_OK);
    assert.equal(resolveStudioAiAccessRefresh(null, 'daily_discovery').kind, 'unavailable');
    assert.equal(resolveStudioAiAccessRefresh(EMPTY_STUDIO_AI_ACCESS, 'daily_discovery').kind, 'revoked');
    assert.equal(resolveStudioAiAccessRefresh(granted, 'daily_discovery').kind, 'granted');
  });

  it('keeps production assistant modules independent of experimental fixtures', () => {
    const production = [
      'src/components/studio/assistant/DailyDiscoveryAssist.tsx',
      'src/components/studio/assistant/DailyQuotesAssist.tsx',
      'src/components/studio/assistant/StudioAssistantPanel.tsx',
      'src/components/studio/assistant/AssistEntrySlot.tsx',
      'src/components/studio/assistant/StudioAssistantEntry.tsx',
      'src/components/studio/assistant/StudioAssistantLayout.tsx',
      'src/components/studio/assistant/StudioEditorHeader.tsx',
      'src/hooks/useEditorialAssistSession.ts',
      'src/hooks/useStudioAiAccess.ts',
      'src/lib/api/studioAi.ts',
      'src/lib/studio/editorialAssist.ts',
      'src/lib/studio/editorialAssistLifecycle.ts',
      'src/app/studio/studio-assist.css',
      'src/components/studio/daily-discovery/DailyDiscoveryDayEditor.tsx',
      'src/components/studio/daily-discovery/DailyDiscoverySpecialEditor.tsx',
      'src/components/studio/daily-quotes/DailyQuotesEditor.tsx',
    ];
    for (const file of production) {
      const source = readFileSync(file, 'utf8');
      assert.equal(source.includes('editorialAssistFixtures'), false, file);
      assert.equal(source.includes('StudioAssistantPreviewClient'), false, file);
      assert.equal(source.includes('renewalFixtures'), false, file);
      assert.equal(source.includes('renewalTargets'), false, file);
      assert.equal(source.includes('studio-assistant-preview'), false, file);
      assert.equal(source.includes('studio-renewal-preview'), false, file);
      assert.equal(source.includes('studio-assist-fixture'), false, file);
    }
  });

  it('does not write editorial content from the assistant helpers', () => {
    const source = readFileSync('src/hooks/useEditorialAssistSession.ts', 'utf8');
    assert.equal(source.includes('saveDailyDiscovery'), false);
    assert.equal(source.includes('publishDailyDiscovery'), false);
    assert.equal(source.includes('openai'), false);
    const discovery = readFileSync('src/components/studio/assistant/DailyDiscoveryAssist.tsx', 'utf8');
    assert.equal(discovery.includes('saveDailyDiscovery'), false);
    assert.equal(discovery.includes('publishDailyDiscovery'), false);
  });
});
