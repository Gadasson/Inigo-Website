'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  AssistEntryProvider,
  VisibleAssistEntry,
} from '@/components/studio/assistant/AssistEntrySlot';
import StudioAssistantLayout from '@/components/studio/assistant/StudioAssistantLayout';
import StudioAssistantPanel from '@/components/studio/assistant/StudioAssistantPanel';
import { useEditorialAssistSession } from '@/hooks/useEditorialAssistSession';
import { useStudioAiAccess } from '@/hooks/useStudioAiAccess';
import {
  applyDailyDiscoveryAssistPatch,
  canShowEditorialAssistEntry,
  dailyDiscoveryAssistContext,
  dailyDiscoveryAssistRequestLanguage,
  dailyDiscoveryAssistSnapshot,
  dailyDiscoveryContentIsEmpty,
  dailyDiscoveryFieldSuggestions,
  filterAssistActions,
  undoDailyDiscoveryAssistApply,
  DAILY_DISCOVERY_ASSIST_ACTIONS,
  type DailyDiscoveryAssistAction,
  type EditorialAssistApplyRecord,
} from '@/lib/studio/editorialAssist';
import {
  assistEditorIdentityKey,
  discoveryDestinationCanApply,
  discoveryDestinationCanCreateDraft,
  discoveryTranslationNeedsReplacementConfirm,
  type DiscoveryDestination,
} from '@/lib/studio/editorialAssistLifecycle';
import type { DailyDiscoveryFormState } from '@/lib/studio/dailyDiscoveryEditor';
import type { DailyDiscoveryLanguage } from '@/lib/api/studioDailyDiscovery';

type Props = {
  canEdit: boolean;
  editorWritable: boolean;
  language: DailyDiscoveryLanguage;
  form: DailyDiscoveryFormState;
  siblingForm?: DailyDiscoveryFormState | null;
  month?: number;
  day?: number;
  placementDate?: string;
  editorIdentity?: string;
  undoIdentity?: string;
  destination?: DiscoveryDestination | null;
  applyForm: (next: DailyDiscoveryFormState) => void;
  applyDestinationForm?: (next: DailyDiscoveryFormState) => void;
  onCreateDestinationDraft?: () => Promise<boolean>;
  onSwitchToDestination?: () => void;
  children: React.ReactNode;
};

type ScopedUndo = EditorialAssistApplyRecord<DailyDiscoveryFormState> & {
  identity: string;
  language: DailyDiscoveryLanguage;
};

export default function DailyDiscoveryAssist({
  canEdit,
  editorWritable,
  language,
  form,
  siblingForm,
  month,
  day,
  placementDate,
  editorIdentity,
  undoIdentity,
  destination,
  applyForm,
  applyDestinationForm,
  onCreateDestinationDraft,
  onSwitchToDestination,
  children,
}: Props) {
  const t = useTranslations('editorialAssist');
  const ai = useStudioAiAccess('daily_discovery', canEdit);
  const visible = canShowEditorialAssistEntry({
    domainCanEdit: canEdit,
    editorWritable,
    aiAccessAllowsDomain: ai.allowed,
  });
  const actions = filterAssistActions(DAILY_DISCOVERY_ASSIST_ACTIONS, ai.availableActions);
  const destinationLanguage: DailyDiscoveryLanguage = language === 'he' ? 'en' : 'he';
  const destinationState: DiscoveryDestination = useMemo(
    () =>
      destination ?? {
        language: destinationLanguage,
        status: siblingForm ? 'draft' : 'unavailable',
        canEdit: Boolean(siblingForm),
        dirty: false,
        form: siblingForm ?? null,
        versionId: null,
        revision: null,
      },
    [destination, destinationLanguage, siblingForm],
  );
  const recordKey =
    editorIdentity ??
    assistEditorIdentityKey({
      domain: 'daily_discovery',
      recordId: `${month ?? ''}-${day ?? ''}-${placementDate ?? ''}`,
      sourceLanguage: 'he',
      destinationLanguage: 'en',
      versionId: '',
      revision: '',
    });
  const undoKey = undoIdentity ?? recordKey;
  const identity = `${recordKey}|active:${language}`;
  const snapshot = JSON.stringify({
    identity,
    version: undoKey,
    source: dailyDiscoveryAssistSnapshot(form),
    destination: destinationState.form ? dailyDiscoveryAssistSnapshot(destinationState.form) : null,
    destinationStatus: destinationState.status,
  });
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const preserveSuggestionAfterDestinationCreate = useRef(false);
  const creatingDestinationRef = useRef(false);
  const sourceAtCreate = useRef<string | null>(null);
  const preferredAction = dailyDiscoveryContentIsEmpty(form) ? 'generate' : 'improve_message';
  const aiRef = useRef(ai);
  aiRef.current = ai;

  const onAccessRevoked = useCallback(() => {
    aiRef.current.revoke();
  }, []);

  const session = useEditorialAssistSession({
    domain: 'daily_discovery',
    contentLanguage: language,
    identity,
    snapshot,
    availableActions: actions,
    defaultAction: actions.includes(preferredAction) ? preferredAction : actions[0] ?? 'generate',
    buildContext: () => dailyDiscoveryAssistContext({ form, language }),
    requestLanguage: (action) => dailyDiscoveryAssistRequestLanguage(action, language),
    canGenerate: ai.allowed,
    onAccessRevoked,
    revalidateAccess: ai.refresh,
  });
  const [undoByLanguage, setUndoByLanguage] = useState<Partial<Record<DailyDiscoveryLanguage, ScopedUndo>>>({});
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [creatingDestination, setCreatingDestination] = useState(false);
  const [destinationError, setDestinationError] = useState<string | null>(null);
  const undoRecord = undoByLanguage[language] ?? null;
  const closeSession = session.close;
  useEffect(() => {
    if (!visible && session.open) closeSession();
  }, [closeSession, session.open, visible]);

  useEffect(() => {
    setReplaceConfirmed(false);
    setDestinationError(null);
  }, [identity]);

  useEffect(() => {
    setUndoByLanguage((current) => {
      const next: Partial<Record<DailyDiscoveryLanguage, ScopedUndo>> = {};
      for (const key of ['he', 'en'] as DailyDiscoveryLanguage[]) {
        const entry = current[key];
        if (entry && entry.identity === undoKey) next[key] = entry;
      }
      return next;
    });
  }, [undoKey]);

  const translating = session.action === 'translate';
  const destinationForm = destinationState.form;
  const comparisonForm = translating && destinationForm ? destinationForm : form;

  const fields = useMemo(() => {
    if (!session.parsed || session.parsed.domain !== 'daily_discovery') return [];
    return session.withSelection(
      dailyDiscoveryFieldSuggestions(
        comparisonForm,
        session.parsed.patch,
        session.parsed.fieldExplanations,
      ),
    );
  }, [comparisonForm, session]);

  const sourceFields = useMemo(() => {
    if (!translating || !session.parsed || session.parsed.domain !== 'daily_discovery') return [];
    return dailyDiscoveryFieldSuggestions(form, session.parsed.patch, session.parsed.fieldExplanations);
  }, [form, session.parsed, translating]);

  const applyIds = useCallback(
    async (ids: string[]) => {
      if (!ai.allowed || !editorWritable) return;
      const applySnapshot = snapshotRef.current;
      const stillAllowed = await aiRef.current.refresh();
      if (!stillAllowed) {
        onAccessRevoked();
        return;
      }
      if (snapshotRef.current !== applySnapshot) return;
      if (!session.parsed || session.parsed.domain !== 'daily_discovery' || session.stale) return;
      if (session.action === 'translate') {
        if (!destinationForm || !applyDestinationForm || !discoveryDestinationCanApply(destinationState)) {
          return;
        }
        if (discoveryTranslationNeedsReplacementConfirm(destinationState) && !replaceConfirmed) {
          return;
        }
        const before = destinationForm;
        const after = applyDailyDiscoveryAssistPatch(destinationForm, session.parsed.patch, ids);
        applyDestinationForm(after);
        setUndoByLanguage((current) => ({
          ...current,
          [destinationState.language]: {
            before,
            after,
            identity: undoKey,
            language: destinationState.language,
          },
        }));
        session.markApplied();
        onSwitchToDestination?.();
        return;
      }
      const before = form;
      const after = applyDailyDiscoveryAssistPatch(form, session.parsed.patch, ids);
      applyForm(after);
      setUndoByLanguage((current) => ({
        ...current,
        [language]: { before, after, identity: undoKey, language },
      }));
      session.markApplied();
    },
    [
      ai.allowed,
      onAccessRevoked,
      applyDestinationForm,
      applyForm,
      destinationForm,
      destinationState,
      editorWritable,
      form,
      language,
      onSwitchToDestination,
      undoKey,
      replaceConfirmed,
      session,
    ],
  );

  const createDestination = useCallback(async () => {
    if (creatingDestinationRef.current) return;
    if (!aiRef.current.allowed) return;
    if (!onCreateDestinationDraft || !discoveryDestinationCanCreateDraft(destinationState)) return;
    creatingDestinationRef.current = true;
    setCreatingDestination(true);
    setDestinationError(null);
    preserveSuggestionAfterDestinationCreate.current = true;
    sourceAtCreate.current = dailyDiscoveryAssistSnapshot(form);
    try {
      const created = await onCreateDestinationDraft();
      if (!created) {
        preserveSuggestionAfterDestinationCreate.current = false;
        setDestinationError(t('destinationDraftFailed'));
      }
    } catch {
      preserveSuggestionAfterDestinationCreate.current = false;
      setDestinationError(t('destinationDraftFailed'));
    } finally {
      creatingDestinationRef.current = false;
      setCreatingDestination(false);
    }
  }, [destinationState, form, onCreateDestinationDraft, t]);

  useEffect(() => {
    if (!preserveSuggestionAfterDestinationCreate.current) return;
    if (destinationState.status !== 'draft') return;
    preserveSuggestionAfterDestinationCreate.current = false;
    if (sourceAtCreate.current != null && sourceAtCreate.current === dailyDiscoveryAssistSnapshot(form)) {
      session.rebaseSnapshot(snapshotRef.current);
    }
    sourceAtCreate.current = null;
  }, [destinationState.status, form, session, snapshot]);

  const undo = useCallback(() => {
    const record = undoByLanguage[language];
    if (!record || record.identity !== undoKey || record.language !== language) return;
    applyForm(undoDailyDiscoveryAssistApply(form, record));
    setUndoByLanguage((current) => {
      const next = { ...current };
      delete next[language];
      return next;
    });
  }, [applyForm, form, language, undoKey, undoByLanguage]);

  const panel = (
    <StudioAssistantPanel
      domain="daily_discovery"
      contentLanguage={language}
      contentEmpty={dailyDiscoveryContentIsEmpty(form)}
      actions={actions.map((id) => ({
        id,
        label: t(`ddAction.${id}`),
      }))}
      selectedAction={session.action as DailyDiscoveryAssistAction}
      instruction={session.instruction}
      refinement={session.refinement}
      status={session.status}
      errorKind={session.errorKind}
      fields={fields}
      sourceFields={sourceFields}
      explanation={session.parsed?.explanation ?? null}
      warnings={session.parsed?.warnings ?? []}
      stale={session.stale}
      canUndo={undoRecord != null && undoRecord.identity === undoKey}
      appliedNotice={session.appliedNotice || (undoRecord != null && undoRecord.identity === undoKey)}
      personalUsage={session.personalUsage}
      usage={session.usage}
      translation={
        translating
          ? {
              sourceLanguage: language,
              destinationLanguage,
              destinationStatus: destinationState.status,
              destinationWritable: discoveryDestinationCanApply(destinationState),
              destinationCanCreate: Boolean(onCreateDestinationDraft) && discoveryDestinationCanCreateDraft(destinationState),
              needsReplacementConfirm: discoveryTranslationNeedsReplacementConfirm(destinationState),
              replacementConfirmed: replaceConfirmed,
              creatingDestination,
              destinationError,
              onConfirmReplacement: () => setReplaceConfirmed(true),
              onCreateDestination: () => void createDestination(),
            }
          : null
      }
      onActionChange={session.setAction}
      onInstructionChange={session.setInstruction}
      onRefinementChange={session.setRefinement}
      onGenerate={() => void session.generate(false)}
      onToggleField={(id) => {
        const field = fields.find((item) => item.id === id)?.selected ?? false;
        session.toggleField(id, field);
      }}
      onApplyField={(id) => void applyIds([id])}
      onApplySelected={() => void applyIds(fields.filter((field) => field.selected).map((field) => field.id))}
      onGenerateAnother={() => void session.generate(true)}
      onDismissSuggestion={session.dismissSuggestion}
      onUndo={undo}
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
