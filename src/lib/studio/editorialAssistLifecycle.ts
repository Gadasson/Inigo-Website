import type { StudioAiDomain } from '@/lib/api/studioAi';
import {
  primaryLanguageCode,
  type DailyQuoteFormState,
  type DailyQuoteTranslationDraft,
} from '@/lib/studio/dailyQuotesEditor';
import type { DailyDiscoveryFormState } from '@/lib/studio/dailyDiscoveryEditor';
import type { DailyDiscoveryLanguage } from '@/lib/api/studioDailyDiscovery';
import type { DailyDiscoveryAssistPatch, DailyQuotesAssistPatch } from '@/lib/studio/editorialAssist';

export type AssistLanguage = 'he' | 'en';

export function isSupportedAssistLanguage(language: string | null | undefined): boolean {
  const code = primaryLanguageCode(language);
  return code === 'he' || code === 'en';
}

export function assistDestinationLanguage(source: AssistLanguage): AssistLanguage {
  return source === 'he' ? 'en' : 'he';
}

/** The language the Studio AI backend writes into suggested fields. */
export function assistRequestLanguage(action: string, source: AssistLanguage): AssistLanguage {
  return action === 'translate' ? assistDestinationLanguage(source) : source;
}

export type AssistRequestTicket = {
  generation: number;
  signal: AbortSignal;
};

/**
 * One in-flight suggestion. A later close, unmount, or identity change
 * invalidates the ticket so a late response cannot update a newer request.
 * Aborting the browser request does not guarantee provider billing stops.
 */
export function createAssistRequestLifecycle() {
  let generation = 0;
  let controller: AbortController | null = null;
  let inFlight = false;

  return {
    get busy() {
      return inFlight;
    },
    start(): AssistRequestTicket | null {
      if (inFlight) return null;
      inFlight = true;
      controller?.abort();
      controller = new AbortController();
      generation += 1;
      return { generation, signal: controller.signal };
    },
    accepts(ticket: AssistRequestTicket): boolean {
      return inFlight && ticket.generation === generation && !ticket.signal.aborted;
    },
    finish(ticket: AssistRequestTicket): boolean {
      if (!this.accepts(ticket)) return false;
      inFlight = false;
      controller = null;
      return true;
    },
    cancel(): void {
      controller?.abort();
      controller = null;
      inFlight = false;
      generation += 1;
    },
  };
}

export type AssistRequestLifecycle = ReturnType<typeof createAssistRequestLifecycle>;

export type DiscoveryDestinationStatus = 'draft' | 'published' | 'missing' | 'unavailable';

export type DiscoveryDestination = {
  language: DailyDiscoveryLanguage;
  status: DiscoveryDestinationStatus;
  canEdit: boolean;
  dirty: boolean;
  form: DailyDiscoveryFormState | null;
  versionId: number | null;
  revision: number | null;
};

export function discoveryDestinationHasContent(form: DailyDiscoveryFormState | null): boolean {
  if (!form) return false;
  if (form.title.trim() || form.message.trim() || form.question.trim()) return true;
  return form.options.some(
    (option) => option.label.trim() || option.description.trim() || option.target_hint.trim(),
  );
}

export function discoveryTranslationNeedsReplacementConfirm(destination: DiscoveryDestination): boolean {
  if (!destination.form) return false;
  return destination.dirty || discoveryDestinationHasContent(destination.form);
}

export function discoveryDestinationCanApply(destination: DiscoveryDestination): boolean {
  return destination.status === 'draft' && destination.canEdit && destination.form != null;
}

export function discoveryDestinationCanCreateDraft(destination: DiscoveryDestination): boolean {
  return destination.canEdit && (destination.status === 'published' || destination.status === 'missing');
}

const INTERNAL_QUOTE_MARKERS = new Set([
  'original_suggestion',
  'ai_generated',
  'ai_suggestion',
  'generated',
]);

export function isInternalQuoteMarker(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return INTERNAL_QUOTE_MARKERS.has(value.trim().toLowerCase());
}

export function supportedQuoteTranslations(
  translations: DailyQuoteTranslationDraft[],
): DailyQuoteTranslationDraft[] {
  return translations.filter((row) => isSupportedAssistLanguage(row.language));
}

export function quoteTranslationReplacementNeeded(
  form: DailyQuoteFormState,
  destination: AssistLanguage,
  baselineTranslation?: string | null,
): boolean {
  const row = form.translations.find(
    (item) => primaryLanguageCode(item.language) === destination,
  );
  if (!row) return false;
  if (row.quote.trim()) return true;
  if (baselineTranslation != null && row.quote !== baselineTranslation) return true;
  return false;
}

export type AssistEditorIdentity = {
  domain: StudioAiDomain;
  recordId: string;
  sourceLanguage: string;
  destinationLanguage: string;
  versionId: string;
  revision: string;
};

export function assistEditorIdentityKey(identity: AssistEditorIdentity): string {
  return [
    identity.domain,
    identity.recordId,
    identity.sourceLanguage,
    identity.destinationLanguage,
    identity.versionId,
    identity.revision,
  ].join('|');
}

export function discoveryAssistSnapshotKey(
  identity: AssistEditorIdentity,
  source: DailyDiscoveryFormState,
  destination: DailyDiscoveryFormState | null,
): string {
  return JSON.stringify({
    identity: assistEditorIdentityKey(identity),
    source: discoveryCopySnapshot(source),
    destination: destination ? discoveryCopySnapshot(destination) : null,
  });
}

function discoveryCopySnapshot(form: DailyDiscoveryFormState) {
  return {
    title: form.title,
    message: form.message,
    question: form.question,
    options: form.options.map((option) => ({
      position: option.position,
      label: option.label,
      description: option.description,
      target_hint: option.target_hint,
    })),
  };
}

export type DiscoveryUndoEntry = {
  identity: string;
  language: DailyDiscoveryLanguage;
  before: DailyDiscoveryFormState;
  after: DailyDiscoveryFormState;
};

export function discoveryUndoAppliesTo(
  entry: DiscoveryUndoEntry | null,
  identity: string,
  language: DailyDiscoveryLanguage,
): boolean {
  return entry != null && entry.identity === identity && entry.language === language;
}

export type QuoteUndoEntry = {
  identity: string;
  before: DailyQuoteFormState;
  after: DailyQuoteFormState;
};

export function quoteUndoAppliesTo(entry: QuoteUndoEntry | null, identity: string): boolean {
  return entry != null && entry.identity === identity;
}

export function discoveryTranslationFields(
  patch: DailyDiscoveryAssistPatch,
): Array<'title' | 'message' | 'question' | 'choice_1' | 'choice_2' | 'hint_1' | 'hint_2'> {
  const fields: Array<'title' | 'message' | 'question' | 'choice_1' | 'choice_2' | 'hint_1' | 'hint_2'> = [];
  if (patch.title != null) fields.push('title');
  if (patch.message != null) fields.push('message');
  if (patch.question != null) fields.push('question');
  if (patch.choice_1) fields.push('choice_1');
  if (patch.choice_2) fields.push('choice_2');
  if (patch.hint_1 != null) fields.push('hint_1');
  if (patch.hint_2 != null) fields.push('hint_2');
  return fields;
}

export function quoteSuggestionIsTranslationOnly(patch: DailyQuotesAssistPatch): boolean {
  return patch.translation != null;
}
