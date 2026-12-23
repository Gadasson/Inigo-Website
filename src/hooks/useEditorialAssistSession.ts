'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  EMPTY_STUDIO_AI_USAGE,
  classifyStudioAiFailure,
  createStudioAiRequestId,
  fetchStudioAiUsage,
  isStudioAiRequestId,
  parseStudioAiUsage,
  postStudioAiSuggestion,
  studioAiUsageBlocksGeneration,
  type StudioAiDomain,
  type StudioAiSuggestionRequest,
  type StudioAiUsage,
} from '@/lib/api/studioAi';
import { createAssistRequestLifecycle } from '@/lib/studio/editorialAssistLifecycle';
import {
  clampAssistInstruction,
  contextWithinAllowlistLimit,
  isEditorialAssistSuggestionStale,
  parseEditorialAssistSuggestion,
  type EditorialAssistAction,
  type EditorialAssistFieldSuggestion,
  type ParsedEditorialSuggestion,
} from '@/lib/studio/editorialAssist';
import type {
  StudioAssistantErrorKind,
  StudioAssistantPanelStatus,
} from '@/components/studio/assistant/StudioAssistantPanel';

type Options = {
  domain: StudioAiDomain;
  contentLanguage: string;
  identity: string;
  snapshot: string;
  availableActions: readonly string[];
  buildContext: () => Record<string, unknown>;
  requestLanguage: (action: EditorialAssistAction) => 'he' | 'en' | null;
  defaultAction: EditorialAssistAction;
  canGenerate: boolean;
  onAccessRevoked: () => void;
  revalidateAccess?: () => Promise<boolean>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function useEditorialAssistSession({
  domain,
  contentLanguage,
  identity,
  snapshot,
  availableActions,
  buildContext,
  requestLanguage,
  defaultAction,
  canGenerate,
  onAccessRevoked,
  revalidateAccess,
}: Options) {
  const { getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<EditorialAssistAction>(defaultAction);
  const [instruction, setInstruction] = useState('');
  const [refinement, setRefinement] = useState('');
  const [status, setStatus] = useState<StudioAssistantPanelStatus>('idle');
  const [errorKind, setErrorKind] = useState<StudioAssistantErrorKind>(null);
  const [parsed, setParsed] = useState<Extract<ParsedEditorialSuggestion, { ok: true }> | null>(
    null,
  );
  const [generatedSnapshot, setGeneratedSnapshot] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [appliedNotice, setAppliedNotice] = useState(false);
  const [usage, setUsage] = useState<StudioAiUsage>(EMPTY_STUDIO_AI_USAGE);
  const lifecycleRef = useRef(createAssistRequestLifecycle());
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const usageEpoch = useRef(0);

  const stale =
    generatedSnapshot != null && isEditorialAssistSuggestionStale(generatedSnapshot, snapshot);

  const refreshUsage = useCallback(async () => {
    const epoch = ++usageEpoch.current;
    try {
      const token = await getIdToken();
      if (!token) return;
      const next = await fetchStudioAiUsage(token);
      if (epoch === usageEpoch.current) setUsage(next);
    } catch {
      // Keep the last server-reported usage. A failed usage read does not invent limits.
    }
  }, [getIdToken]);

  useEffect(() => {
    if (availableActions.length === 0) return;
    if (!availableActions.includes(action)) {
      const next = availableActions[0];
      if (next) setAction(next as EditorialAssistAction);
    }
  }, [action, availableActions]);

  useEffect(() => {
    if (!open) return;
    void refreshUsage();
  }, [open, refreshUsage]);

  const settleInterrupted = useCallback(() => {
    lifecycleRef.current.cancel();
    setStatus((current) => (current === 'loading' ? 'idle' : current));
  }, []);

  useEffect(() => {
    const lifecycle = lifecycleRef.current;
    return () => {
      lifecycle.cancel();
    };
  }, []);

  useEffect(() => {
    lifecycleRef.current.cancel();
    setParsed(null);
    setGeneratedSnapshot(null);
    setSelected({});
    setStatus((current) => (current === 'loading' || current === 'success' ? 'idle' : current));
    setAppliedNotice(false);
  }, [action]);

  useEffect(() => {
    if (canGenerate) return;
    settleInterrupted();
  }, [canGenerate, settleInterrupted]);

  useEffect(() => {
    lifecycleRef.current.cancel();
    setParsed(null);
    setGeneratedSnapshot(null);
    setSelected({});
    setStatus('idle');
    setErrorKind(null);
    setAppliedNotice(false);
    setRefinement('');
  }, [identity]);

  const close = useCallback(() => {
    settleInterrupted();
    setOpen(false);
  }, [settleInterrupted]);

  const dismissSuggestion = useCallback(() => {
    setParsed(null);
    setGeneratedSnapshot(null);
    setSelected({});
    setStatus('idle');
    setErrorKind(null);
    setAppliedNotice(false);
    setRefinement('');
  }, []);

  const generate = useCallback(
    async (useRefinement: boolean) => {
      if (!canGenerate) {
        setStatus('error');
        setErrorKind('permission_denied');
        return;
      }
      if (studioAiUsageBlocksGeneration(usage)) {
        setStatus('error');
        setErrorKind(usage.monthlyBudgetReached ? 'monthly_budget_reached' : 'daily_limit_reached');
        return;
      }
      const ticket = lifecycleRef.current.start();
      if (!ticket) return;
      const requestIdentity = identityRef.current;
      const requestSnapshot = snapshotRef.current;
      setStatus('loading');
      setErrorKind(null);
      setAppliedNotice(false);

      try {
        if (revalidateAccess) {
          const allowed = await revalidateAccess();
          if (!lifecycleRef.current.accepts(ticket)) return;
          if (!allowed) {
            setStatus('error');
            setErrorKind('permission_denied');
            onAccessRevoked();
            return;
          }
        }
        const token = await getIdToken();
        if (!lifecycleRef.current.accepts(ticket)) return;
        if (!token) {
          setStatus('error');
          setErrorKind('permission_denied');
          return;
        }

        if (availableActions.length > 0 && !availableActions.includes(action)) {
          setStatus('error');
          setErrorKind('action_not_allowed');
          return;
        }

        const language = requestLanguage(action);
        if (!language) {
          setStatus('error');
          setErrorKind('invalid_context');
          return;
        }

        const context = buildContext();
        if (!contextWithinAllowlistLimit(context)) {
          setStatus('error');
          setErrorKind('invalid_context');
          return;
        }

        const requestId = createStudioAiRequestId();
        if (!isStudioAiRequestId(requestId)) {
          setStatus('error');
          setErrorKind('invalid_context');
          return;
        }

        const request: StudioAiSuggestionRequest = {
          domain,
          action,
          language,
          instruction: clampAssistInstruction(
            useRefinement ? refinement.trim() || instruction.trim() : instruction.trim(),
          ),
          context,
          request_id: requestId,
        };
        const payload = await postStudioAiSuggestion(request, token, ticket.signal);
        if (!lifecycleRef.current.accepts(ticket) || identityRef.current !== requestIdentity) return;
        if (isRecord(payload) && typeof payload.language === 'string' && payload.language && payload.language !== language) {
          setParsed(null);
          setStatus('error');
          setErrorKind('invalid_provider_response');
          void refreshUsage();
          return;
        }
        const next = parseEditorialAssistSuggestion(payload, domain, {
          contentLanguage,
          action,
        });
        if (!next.ok) {
          setParsed(null);
          setStatus('error');
          setErrorKind('invalid_provider_response');
          void refreshUsage();
          return;
        }
        if (isRecord(payload) && isRecord(payload.usage)) {
          const reported = parseStudioAiUsage(payload.usage);
          setUsage((current) =>
            reported.organization == null && current.organization
              ? { ...reported, organization: current.organization, organizationVisible: current.organizationVisible }
              : reported,
          );
        }
        void refreshUsage();
        setParsed(next);
        setGeneratedSnapshot(requestSnapshot);
        setSelected({});
        setStatus('success');
        setRefinement('');
      } catch (error) {
        if (!lifecycleRef.current.accepts(ticket)) return;
        const kind = classifyStudioAiFailure(error);
        setParsed(null);
        setStatus('error');
        setErrorKind(kind);
        if (
          kind === 'ai_disabled' ||
          kind === 'ai_not_configured' ||
          kind === 'permission_denied' ||
          kind === 'domain_not_allowed'
        ) {
          onAccessRevoked();
        }
        void refreshUsage();
      } finally {
        lifecycleRef.current.finish(ticket);
      }
    },
    [
      action,
      availableActions,
      buildContext,
      canGenerate,
      contentLanguage,
      domain,
      getIdToken,
      instruction,
      onAccessRevoked,
      refreshUsage,
      refinement,
      requestLanguage,
      revalidateAccess,
      usage,
    ],
  );

  const markApplied = useCallback(() => {
    setAppliedNotice(true);
  }, []);

  const rebaseSnapshot = useCallback((nextSnapshot: string) => {
    setGeneratedSnapshot((current) => (current == null ? current : nextSnapshot));
  }, []);

  const withSelection = useCallback(
    (fields: EditorialAssistFieldSuggestion[]) =>
      fields.map((field) => ({
        ...field,
        selected: selected[field.id] ?? field.selected,
      })),
    [selected],
  );

  const selectedIds = useMemo(
    () => Object.entries(selected).filter(([, value]) => value).map(([id]) => id),
    [selected],
  );

  return {
    open,
    setOpen,
    action,
    setAction,
    instruction,
    setInstruction,
    refinement,
    setRefinement,
    status,
    errorKind,
    parsed,
    stale,
    appliedNotice,
    usage,
    personalUsage: usage.personal,
    close,
    dismissSuggestion,
    generate,
    markApplied,
    rebaseSnapshot,
    withSelection,
    selectedIds,
    setSelected,
    toggleField: (id: string, fallback: boolean) => {
      setSelected((current) => ({
        ...current,
        [id]: !(current[id] ?? fallback),
      }));
    },
  };
}
