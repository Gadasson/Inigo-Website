'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  AssistEntryProvider,
  VisibleAssistEntry,
} from '@/components/studio/assistant/AssistEntrySlot';
import StudioAssistantLayout from '@/components/studio/assistant/StudioAssistantLayout';
import StudioAssistantPanel from '@/components/studio/assistant/StudioAssistantPanel';
import { useEditorialAssistSession } from '@/hooks/useEditorialAssistSession';
import { useStudioAiAccess } from '@/hooks/useStudioAiAccess';
import {
  applyDailyQuotesAssistPatch,
  canShowEditorialAssistEntry,
  dailyQuotesAssistContext,
  dailyQuotesAssistRequestLanguage,
  dailyQuotesAssistSnapshot,
  dailyQuotesContentIsEmpty,
  dailyQuotesFieldSuggestions,
  filterAssistActions,
  shouldClearAuthorForOriginalQuote,
  translationTargetLanguage,
  undoDailyQuotesAssistApply,
  DAILY_QUOTES_ASSIST_ACTIONS,
  type DailyQuotesAssistAction,
  type EditorialAssistApplyRecord,
} from '@/lib/studio/editorialAssist';
import {
  assistEditorIdentityKey,
  isSupportedAssistLanguage,
  quoteTranslationReplacementNeeded,
} from '@/lib/studio/editorialAssistLifecycle';
import { primaryLanguageCode, type DailyQuoteFormState } from '@/lib/studio/dailyQuotesEditor';

type Props = {
  canEdit: boolean;
  editorWritable?: boolean;
  form: DailyQuoteFormState;
  baseline?: DailyQuoteFormState;
  editorIdentity?: string;
  duplicateQuotes?: string[];
  applyForm: (next: DailyQuoteFormState) => void;
  children: React.ReactNode;
};

type ScopedUndo = EditorialAssistApplyRecord<DailyQuoteFormState> & { identity: string };

export default function DailyQuotesAssist({
  canEdit,
  editorWritable = canEdit,
  form,
  baseline,
  editorIdentity,
  duplicateQuotes = [],
  applyForm,
  children,
}: Props) {
  const t = useTranslations('editorialAssist');
  const { locale } = useStudioLocale();
  const sourceSupported = isSupportedAssistLanguage(form.language);
  const ai = useStudioAiAccess('daily_quotes', canEdit && sourceSupported);
  const visible = canShowEditorialAssistEntry({
    domainCanEdit: canEdit && sourceSupported,
    editorWritable,
    aiAccessAllowsDomain: ai.allowed,
  });
  const actions = filterAssistActions(DAILY_QUOTES_ASSIST_ACTIONS, ai.availableActions);
  const identity =
    editorIdentity ??
    assistEditorIdentityKey({
      domain: 'daily_quotes',
      recordId: 'quote',
      sourceLanguage: primaryLanguageCode(form.language),
      destinationLanguage: translationTargetLanguage(form.language),
      versionId: '',
      revision: '',
    });
  const snapshot = JSON.stringify({
    identity,
    form: dailyQuotesAssistSnapshot(form),
  });
  const preferredAction = dailyQuotesContentIsEmpty(form) ? 'generate_original' : 'improve_wording';
  const aiRef = useRef(ai);
  aiRef.current = ai;
  const onAccessRevoked = useCallback(() => {
    aiRef.current.revoke();
  }, []);
  const session = useEditorialAssistSession({
    domain: 'daily_quotes',
    contentLanguage: form.language,
    identity,
    snapshot,
    availableActions: actions,
    defaultAction: actions.includes(preferredAction)
      ? preferredAction
      : actions[0] ?? 'improve_wording',
    buildContext: () => dailyQuotesAssistContext(form),
    requestLanguage: (action) => dailyQuotesAssistRequestLanguage(action, form.language),
    canGenerate: ai.allowed && sourceSupported,
    onAccessRevoked,
    revalidateAccess: ai.refresh,
  });
  const [undoRecord, setUndoRecord] = useState<ScopedUndo | null>(null);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const undoRef = useRef(undoRecord);
  undoRef.current = undoRecord;
  const closeSession = session.close;
  useEffect(() => {
    if (!visible && session.open) closeSession();
  }, [closeSession, session.open, visible]);

  useEffect(() => {
    setUndoRecord((current) => (current && current.identity === identity ? current : null));
    setReplaceConfirmed(false);
  }, [identity]);

  const translating = session.action === 'translate';
  const destination = translationTargetLanguage(form.language);
  const destinationRow = form.translations.find(
    (row) => primaryLanguageCode(row.language) === destination,
  );
  const baselineDestination = baseline?.translations.find(
    (row) => primaryLanguageCode(row.language) === destination,
  );
  const needsReplacement =
    quoteTranslationReplacementNeeded(
      form,
      destination,
      baselineDestination ? baselineDestination.quote : null,
    ) ||
    (destinationRow != null &&
      baselineDestination != null &&
      (destinationRow.quote !== baselineDestination.quote ||
        destinationRow.author !== baselineDestination.author));

  const fields = useMemo(() => {
    if (!session.parsed || session.parsed.domain !== 'daily_quotes') return [];
    return session.withSelection(
      dailyQuotesFieldSuggestions(
        form,
        session.parsed.patch,
        session.parsed.fieldExplanations,
        locale,
      ),
    );
  }, [form, locale, session]);

  const warnings = useMemo(() => {
    const next = [...(session.parsed?.warnings ?? [])];
    if (
      session.parsed?.domain === 'daily_quotes' &&
      shouldClearAuthorForOriginalQuote(
        form,
        session.parsed.patch,
        fields.filter((field) => field.selected).map((field) => field.id),
      )
    ) {
      next.push(t('quotesClearAuthor'));
    }
    return next;
  }, [fields, form, session.parsed, t]);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const applyIds = useCallback(
    async (ids: string[]) => {
      if (!ai.allowed || !editorWritable || !sourceSupported) return;
      const applySnapshot = snapshotRef.current;
      const stillAllowed = await aiRef.current.refresh();
      if (!stillAllowed) {
        onAccessRevoked();
        return;
      }
      if (snapshotRef.current !== applySnapshot) return;
      if (!session.parsed || session.parsed.domain !== 'daily_quotes' || session.stale) return;
      const selected = session.action === 'translate' ? ids.filter((id) => id === 'translation') : ids;
      if (session.action === 'translate' && needsReplacement && !replaceConfirmed) return;
      const before = form;
      const after = applyDailyQuotesAssistPatch(
        form,
        session.parsed.patch,
        selected,
        translationTargetLanguage(form.language),
      );
      applyForm(after);
      setUndoRecord({ before, after, identity });
      session.markApplied();
    },
    [
      ai.allowed,
      onAccessRevoked,
      applyForm,
      editorWritable,
      form,
      identity,
      needsReplacement,
      replaceConfirmed,
      session,
      sourceSupported,
    ],
  );

  const panel = (
    <StudioAssistantPanel
      domain="daily_quotes"
      contentLanguage={form.language}
      contentEmpty={dailyQuotesContentIsEmpty(form)}
      actions={actions.map((id) => ({
        id,
        label: t(`dqAction.${id}`),
      }))}
      selectedAction={session.action as DailyQuotesAssistAction}
      instruction={session.instruction}
      refinement={session.refinement}
      status={session.status}
      errorKind={session.errorKind}
      fields={fields}
      sourceFields={
        translating
          ? fields
              .filter((field) => field.id === 'translation')
              .map((field) => ({ ...field, current: form.quote }))
          : []
      }
      explanation={session.parsed?.explanation ?? null}
      warnings={warnings}
      stale={session.stale}
      canUndo={undoRecord != null && undoRecord.identity === identity}
      appliedNotice={session.appliedNotice}
      duplicateQuotes={duplicateQuotes}
      personalUsage={session.personalUsage}
      usage={session.usage}
      originalSuggestion={
        session.parsed?.domain === 'daily_quotes' && session.parsed.patch.isOriginalSuggestion === true
      }
      translation={
        translating
          ? {
              sourceLanguage: primaryLanguageCode(form.language) === 'en' ? 'en' : 'he',
              destinationLanguage: destination,
              destinationStatus: 'draft',
              destinationWritable: true,
              destinationCanCreate: false,
              needsReplacementConfirm: needsReplacement,
              replacementConfirmed: replaceConfirmed,
              creatingDestination: false,
              destinationError: null,
              onConfirmReplacement: () => setReplaceConfirmed(true),
              onCreateDestination: () => undefined,
            }
          : null
      }
      onActionChange={session.setAction}
      onInstructionChange={session.setInstruction}
      onRefinementChange={session.setRefinement}
      onGenerate={() => void session.generate(false)}
      onToggleField={(id) => {
        const field = fields.find((item) => item.id === id);
        session.toggleField(id, field?.selected ?? false);
      }}
      onApplyField={(id) => void applyIds([id])}
      onApplySelected={() => void applyIds(fields.filter((field) => field.selected).map((field) => field.id))}
      onGenerateAnother={() => void session.generate(true)}
      onDismissSuggestion={session.dismissSuggestion}
      onUndo={() => {
        const record = undoRef.current;
        if (!record || record.identity !== identity) return;
        applyForm(undoDailyQuotesAssistApply(form, record));
        setUndoRecord(null);
      }}
      onClose={session.close}
    />
  );

  return (
    <AssistEntryProvider
      entry={
        <VisibleAssistEntry
          visible={visible && actions.length > 0}
          onOpen={() => session.setOpen(true)}
          open={visible && session.open}
          unavailable={ai.status === 'unavailable'}
          onRetry={() => void ai.refresh()}
        />
      }
    >
      <StudioAssistantLayout open={visible && session.open} panel={panel}>
        {children}
      </StudioAssistantLayout>
    </AssistEntryProvider>
  );
}
