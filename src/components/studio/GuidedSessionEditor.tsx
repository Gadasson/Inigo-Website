'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  getGuidedSession,
  parseStudioGuidedSession,
  updateGuidedSessionDraft,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { getStudioApiFieldErrors, getStudioApiErrorCode, parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import {
  applyAuthoringTaxonomyToForm,
  buildGuidedSessionPatch,
  sessionToEditorForm,
  type GuidedSessionEditorForm,
} from '@/lib/studio/guidedSessionEditorForm';
import {
  parseCreatorWorkspaceSection,
  type CreatorWorkspaceSection,
} from '@/lib/studio/creatorWorkspaceSections';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { buildGuidedSessionWorkspaceReadiness } from '@/lib/studio/workspaceReadiness';
import {
  isGuidedSessionMediaBlockingPublish,
  type GuidedSessionMediaActivity,
} from '@/lib/studio/guidedSessionMedia';
import { normalizeTimeSuitability, type TimeSuitabilityValue } from '@/lib/studio/timeSuitability';
import {
  guidedSessionDurationDisplayLabel,
  isGuidedSessionDurationFromMedia,
  guidedSessionDurationMediaSource,
} from '@/lib/studio/guidedSessionDuration';
import type { OnGuidedSessionMediaUpdated } from '@/lib/studio/guidedSessionMediaTypes';
import { useGuidedSessionTaxonomy } from '@/hooks/useGuidedSessionTaxonomy';
import { useGuidedSessionVideoOptimizationPolling } from '@/hooks/useGuidedSessionVideoOptimizationPolling';
import { useLiveMediaReplacementPolling } from '@/hooks/useLiveMediaReplacementPolling';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import {
  creatorReturnedPatchToken,
  creatorSessionEditorialStatus,
  creatorSessionIsRejected,
} from '@/lib/studio/creatorEditorial';
import { editorialStatusLabelKey, historyEventLabelKey } from '@/lib/studio/contentReviewLifecycle';
import {
  isGuidedSessionFieldDisabled,
  studioEditorCapabilities,
} from '@/lib/studio/guidedSessionCapabilities';
import {
  buildLiveGuidedSessionPatch,
  liveAutosaveDecision,
  livePatchPayloadKey,
} from '@/lib/studio/liveGuidedSessionPatch';
import { liveEditReviewEntries } from '@/lib/studio/liveEditReview';
import { submitPublishedEdits } from '@/lib/studio/publishedEditSubmission';
import {
  applyPracticeSelectionToForm,
  applyPrimaryCategorySelectionToForm,
  getLibraryTopicsForPractice,
  toggleLibraryTopic,
} from '@/lib/studio/guidedSessionTaxonomy';
import GuidedSessionFormFields from '@/components/studio/GuidedSessionFormFields';
import CreatorWorkspace from '@/components/studio/workspace/CreatorWorkspace';
import WorkspaceOverview from '@/components/studio/workspace/WorkspaceOverview';
import GuidedSessionOwnershipIndicator from '@/components/studio/guided-session/GuidedSessionOwnershipIndicator';
import GuidedSessionInstructorSection from '@/components/studio/guided-session/GuidedSessionInstructorSection';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import GuidedSessionInstructorReassignDialog from '@/components/studio/guided-session/GuidedSessionInstructorReassignDialog';
import {
  canCreateGuidedSessionForSelf,
  shouldShowOwnershipIndicator,
  type OwnershipSelection,
} from '@/lib/studio/guidedSessionOnBehalf';
import {
  reassignGuidedSessionInstructor,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import {
  buildReassignmentPayload,
  currentReassignmentSelection,
  getStudioReassignmentBlockReason,
  instructorDisplayForSession,
  applyAuthoritativeReassignmentForm,
  applyAuthoritativeReassignmentSession,
  instructorCreditIsLocked,
  notifyGuidedSessionLibraryChanged,
  reassignmentErrorMessageKey,
  serverSessionUpdatedAt,
  sessionAllowsInstructorReassignment,
  sessionMediaIsProcessing,
  sessionShowsInstructorReassignmentSection,
} from '@/lib/studio/guidedSessionInstructorReassignment';

const GuidedSessionWorkspaceTabs = dynamic(
  () => import('@/components/studio/guided-session/GuidedSessionWorkspaceTabs'),
  {
    ssr: false,
    loading: () => <GuidedSessionEditorLoading />,
  },
);

function GuidedSessionEditorLoading() {
  const t = useTranslations('editor');
  return (
    <p className="studio-form-page__status" role="status">
      {t('loading')}
    </p>
  );
}

const STATUS_PHASE_KEYS = {
  draft: 'draft',
  awaiting_approval: 'awaitingApproval',
  live: 'live',
  offline: 'offline',
  archived: 'archived',
} as const;

type Props = {
  sessionId: number;
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_MS = 700;

export default function GuidedSessionEditor({ sessionId }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, getIdToken } = useAuth();
  const { guidedSessionOnBehalf, capabilities: studioCapabilities, guidedMediaDirectUploadEnabled, refresh } = useStudioAccess();
  const locale = useLocale();
  const t = useTranslations('editor');
  const tReassign = useTranslations('reassign');
  const ts = useTranslations('status');
  const tSessions = useTranslations('sessions');
  const tf = useTranslations('fields');
  const tMedia = useTranslations('media');
  const tReview = useTranslations('contentReview');
  const { taxonomy, loading: taxonomyLoading, error: taxonomyError } =
    useGuidedSessionTaxonomy();
  const [session, setSession] = useState<StudioGuidedSession | null>(null);
  const [form, setForm] = useState<GuidedSessionEditorForm | null>(null);
  const [baseline, setBaseline] = useState<GuidedSessionEditorForm | null>(null);
  const baselineRef = useRef<GuidedSessionEditorForm | null>(null);
  const topicMemoryRef = useRef<Record<string, string[]>>({});
  const hydratedTaxonomyKeyRef = useRef<string | null>(null);
  const [status, setStatus] = useState<string>('draft');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [timeSuitabilityError, setTimeSuitabilityError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [welcomeVisible, setWelcomeVisible] = useState(false);
  const [mediaActivity, setMediaActivity] = useState<GuidedSessionMediaActivity>({
    uploading: false,
    attachPending: false,
  });
  const saveInFlightRef = useRef(false);
  const reassignInFlightRef = useRef(false);
  const sessionRef = useRef<StudioGuidedSession | null>(null);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignBusy, setReassignBusy] = useState(false);
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [reassignSuccess, setReassignSuccess] = useState<string | null>(null);
  const [authorizationLost, setAuthorizationLost] = useState(false);
  const [liveEditMode, setLiveEditMode] = useState(false);
  const [cancelSelectionVersion, setCancelSelectionVersion] = useState(0);
  const [pendingMediaSelections, setPendingMediaSelections] = useState<Set<string>>(() => new Set());
  const [deferredSubmitters, setDeferredSubmitters] = useState<Map<string, () => Promise<boolean>>>(() => new Map());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [cancelReviewOpen, setCancelReviewOpen] = useState(false);
  const submitInFlightRef = useRef(false);
  const liveHasChanges = Boolean(form && baseline && JSON.stringify(form) !== JSON.stringify(baseline));

  sessionRef.current = session;

  const updatePendingMediaSelection = useCallback((slotId: string, pending: boolean) => {
    setPendingMediaSelections((current) => {
      const next = new Set(current);
      if (pending) next.add(slotId); else next.delete(slotId);
      return next;
    });
  }, []);
  const registerDeferredSubmitter = useCallback((slotId: string, submit: (() => Promise<boolean>) | null) => {
    setDeferredSubmitters((current) => {
      const next = new Map(current);
      if (submit) next.set(slotId, submit); else next.delete(slotId);
      return next;
    });
  }, []);

  const activeSection = parseCreatorWorkspaceSection(searchParams.get('section'));

  const capabilities = studioEditorCapabilities(
    session
      ? {
          status: session.status,
          is_available: session.is_available,
          published_at: session.published_at,
          editorial: session.editorial,
        }
      : { status },
  );
  const canEditDraft = capabilities.canEditDraft;
  const canEditLiveMetadata = capabilities.canEditLiveMetadata;
  const isEditable = capabilities.canEditDraft;
  const isLive = capabilities.canReplaceLiveMedia;
  const saveMode = canEditDraft ? 'draft' : canEditLiveMetadata ? 'live' : 'none';
  const blockedLivePatchRef = useRef<string | null>(null);

  const setActiveSection = useCallback(
    (section: CreatorWorkspaceSection) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('welcome');
      if (section === 'overview') {
        params.delete('section');
      } else {
        params.set('section', section);
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const dismissWelcome = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(`studio-welcome-dismissed-${sessionId}`, '1');
    }
    setWelcomeVisible(false);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('welcome');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams, sessionId]);

  const onSessionUpdated = useCallback<OnGuidedSessionMediaUpdated>((updated, meta) => {
    setSession(updated);
    setStatus(updated.status);

    if (meta?.durationDetected) {
      const nextForm = sessionToEditorForm(updated);
      setForm((prev) =>
        prev
          ? {
              ...prev,
              durationMm: nextForm.durationMm,
              durationSs: nextForm.durationSs,
            }
          : nextForm,
      );
      setBaseline((prev) => {
        const merged = prev
          ? {
              ...prev,
              durationMm: nextForm.durationMm,
              durationSs: nextForm.durationSs,
            }
          : nextForm;
        baselineRef.current = merged;
        return merged;
      });
    }
  }, []);

  useGuidedSessionVideoOptimizationPolling({
    session,
    enabled: isEditable,
    getIdToken,
    onSessionUpdated: (updated) => {
      onSessionUpdated(updated);
    },
  });

  useLiveMediaReplacementPolling({
    session,
    enabled: isLive,
    getIdToken,
    onSessionUpdated: (updated) => {
      onSessionUpdated(updated);
    },
  });

  const onSessionPublished = useCallback((updated: StudioGuidedSession) => {
    const nextForm = applyAuthoringTaxonomyToForm(
      sessionToEditorForm(updated),
      updated,
      taxonomy,
    );
    setSession(updated);
    setStatus(updated.status);
    setForm(nextForm);
    setBaseline(nextForm);
    baselineRef.current = nextForm;
    setSaveState('idle');
    setSaveError(null);
    setTimeSuitabilityError(null);
  }, [taxonomy]);

  useEffect(() => {
    baselineRef.current = baseline;
  }, [baseline]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(null);
      setLoadErrorStatus(null);
      setIsReady(false);
      setSaveState('idle');
      setSaveError(null);
      setTimeSuitabilityError(null);

      try {
        const token = await getIdToken();
        const data = await getGuidedSession(sessionId, token);
        if (cancelled) return;

        const initial = sessionToEditorForm(data);
        hydratedTaxonomyKeyRef.current = null;
        topicMemoryRef.current = initial.practice
          ? { [initial.practice]: initial.libraryTopics }
          : {};
        setSession(data);
        setStatus(data.status);
        setForm(initial);
        setBaseline(initial);
        baselineRef.current = initial;
        setIsReady(true);
      } catch (err) {
        if (!cancelled) {
          const status = err instanceof StudioApiError ? err.status : null;
          setLoadErrorStatus(status);
          if (status === 403) {
            refresh();
            setLoadError(t('sessionUnavailable'));
          } else if (status === 404) {
            setLoadError(t('sessionNotFound'));
          } else {
            setLoadError(parseStudioApiError(err));
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [sessionId, getIdToken, t, refresh]);

  useEffect(() => {
    if (!session || !taxonomy) return;
    const key = `${session.id}:${taxonomy.libraryTopicsSupported ? 'v2' : 'legacy'}`;
    if (hydratedTaxonomyKeyRef.current === key) return;
    hydratedTaxonomyKeyRef.current = key;
    setForm((prev) => (prev ? applyAuthoringTaxonomyToForm(prev, session, taxonomy) : prev));
    setBaseline((prev) => {
      if (!prev) return prev;
      const next = applyAuthoringTaxonomyToForm(prev, session, taxonomy);
      baselineRef.current = next;
      if (next.practice) {
        topicMemoryRef.current[next.practice] = next.libraryTopics;
      }
      return next;
    });
  }, [session, taxonomy]);

  useEffect(() => {
    if (searchParams.get('welcome') !== '1') {
      setWelcomeVisible(false);
      return;
    }
    if (typeof window === 'undefined') return;
    const dismissed = sessionStorage.getItem(`studio-welcome-dismissed-${sessionId}`);
    setWelcomeVisible(!dismissed);
  }, [searchParams, sessionId]);

  const onFieldChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const { name, value } = e.target;
      if (name === 'practice' && !canEditDraft) return;
      setForm((prev) => {
        if (!prev) return prev;
        const next =
          name === 'practice'
            ? prev.usesLibraryTopics
              ? (() => {
                  topicMemoryRef.current[prev.practice] = prev.libraryTopics;
                  return applyPrimaryCategorySelectionToForm(
                    prev,
                    value,
                    taxonomy,
                    topicMemoryRef.current[value],
                  );
                })()
              : applyPracticeSelectionToForm(prev, value, taxonomy)
            : { ...prev, [name]: value };
        return next;
      });
      setSaveError(null);
      if (saveState === 'saved' || saveState === 'error') {
        setSaveState('idle');
      }
    },
    [saveState, taxonomy, canEditDraft],
  );

  const onLibraryTopicToggle = useCallback(
    (code: string) => {
      setForm((prev) => {
        if (!prev) return prev;
        const available = getLibraryTopicsForPractice(taxonomy, prev.practice);
        const libraryTopics = toggleLibraryTopic(prev.libraryTopics, code, available);
        topicMemoryRef.current[prev.practice] = libraryTopics;
        return {
          ...prev,
          libraryTopics,
          libraryTopicsKnown: true,
        };
      });
      setSaveError(null);
      if (saveState === 'saved' || saveState === 'error') {
        setSaveState('idle');
      }
    },
    [saveState, taxonomy],
  );

  const onTimeSuitabilityChange = useCallback(
    (next: TimeSuitabilityValue[]) => {
      setForm((prev) =>
        prev
          ? { ...prev, timeSuitability: normalizeTimeSuitability(next) }
          : prev,
      );
      setTimeSuitabilityError(null);
      setSaveError(null);
      if (saveState === 'saved' || saveState === 'error') {
        setSaveState('idle');
      }
    },
    [saveState],
  );

  useEffect(() => {
    if ((liveEditMode && liveHasChanges) || pendingMediaSelections.size > 0) {
      const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
      window.addEventListener('beforeunload', protect);
      return () => {
        window.removeEventListener('beforeunload', protect);
      };
    }
  }, [liveEditMode, liveHasChanges, pendingMediaSelections]);

  useEffect(() => {
    if (!isReady || saveMode === 'none' || !form || !baseline) return;
    // Published metadata is saved only by the explicit confirmation action below.
    if (saveMode === 'live') return;

    const patch =
      buildGuidedSessionPatch(form, baseline);
    if (liveAutosaveDecision(patch, blockedLivePatchRef.current) !== 'save') {
      return;
    }

    const timer = window.setTimeout(async () => {
      const currentBaseline = baselineRef.current;
      if (!currentBaseline) return;

      const pendingPatch =
        buildGuidedSessionPatch(form, currentBaseline);
      if (
        liveAutosaveDecision(pendingPatch, blockedLivePatchRef.current) !== 'save'
      ) {
        return;
      }

      setSaveState('saving');
      saveInFlightRef.current = true;
      setSaveError(null);
      setTimeSuitabilityError(null);

      try {
        const token = await getIdToken();
        const returnedToken = creatorReturnedPatchToken(session);
        const updated = await updateGuidedSessionDraft(
          sessionId,
          returnedToken
            ? { ...pendingPatch, expected_updated_at: returnedToken }
            : pendingPatch,
          token,
        );
        const nextBaseline = applyAuthoringTaxonomyToForm(
          sessionToEditorForm(updated),
          updated,
          taxonomy,
        );
        baselineRef.current = nextBaseline;
        blockedLivePatchRef.current = null;
        setBaseline(nextBaseline);
        sessionRef.current = updated;
        setSession(updated);
        setStatus(updated.status);
        if (nextBaseline.practice) {
          topicMemoryRef.current[nextBaseline.practice] = nextBaseline.libraryTopics;
        }
        if (pendingPatch.time_suitability) {
          setForm((prev) =>
            prev
              ? { ...prev, timeSuitability: nextBaseline.timeSuitability }
              : prev,
          );
        }
        setSaveState('saved');
      } catch (err) {
        const fieldErrors = getStudioApiFieldErrors(err);
        const code = getStudioApiErrorCode(err);
        if (code === 'live_field_read_only') {
          blockedLivePatchRef.current = livePatchPayloadKey(pendingPatch);
          setSaveError(t('liveFieldReadOnly'));
          setSaveState('error');
          try {
            const token = await getIdToken();
            const fresh = await getGuidedSession(sessionId, token);
            const reconciled = applyAuthoringTaxonomyToForm(
              sessionToEditorForm(fresh),
              fresh,
              taxonomy,
            );
            baselineRef.current = reconciled;
            blockedLivePatchRef.current = null;
            setBaseline(reconciled);
            setForm(reconciled);
            setSession(fresh);
            setStatus(fresh.status);
          } catch {
            /* Keep the rejected payload blocked so autosave does not loop. */
          }
          return;
        }
        if (fieldErrors.time_suitability) {
          setTimeSuitabilityError(fieldErrors.time_suitability);
          setSaveError(null);
        } else if (err instanceof StudioApiError && (err.status === 403 || err.status === 404)) {
          if (err.status === 403) refresh();
          setSaveError(t('noAccessEdit'));
        } else {
          setSaveError(parseStudioApiError(err));
        }
        setSaveState('error');
      } finally {
        saveInFlightRef.current = false;
      }
    }, AUTOSAVE_MS);

    return () => window.clearTimeout(timer);
  }, [form, baseline, isReady, saveMode, sessionId, getIdToken, t, taxonomy, session, refresh]);

  const savePublishedChanges = useCallback(async () => {
    if (!form || !baseline || !session || saveInFlightRef.current || submitInFlightRef.current) return;
    const patch = buildLiveGuidedSessionPatch(form, baseline);
    if (form.description.trim() !== baseline.description.trim()) {
      (patch as typeof patch & { description?: string }).description = form.description.trim();
    }
    if (!Object.keys(patch).length && pendingMediaSelections.size === 0) { setLiveEditMode(false); return; }
    setReviewOpen(true);
  }, [baseline, form, pendingMediaSelections.size, session]);

  const confirmPublishedChanges = useCallback(async () => {
    if (!form || !baseline || !session || submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    const patch = buildLiveGuidedSessionPatch(form, baseline);
    if (form.description.trim() !== baseline.description.trim()) (patch as typeof patch & { description?: string }).description = form.description.trim();
    saveInFlightRef.current = true;
    setSaveState('saving'); setSaveError(null);
    try {
      const result = await submitPublishedEdits({
        metadataPending: Object.keys(patch).length > 0,
        submitMetadata: async () => {
        const token = await getIdToken();
        const returnedToken = creatorReturnedPatchToken(session);
        const updated = await updateGuidedSessionDraft(sessionId, returnedToken ? { ...patch, expected_updated_at: returnedToken } : patch, token);
        const next = applyAuthoringTaxonomyToForm(sessionToEditorForm(updated), updated, taxonomy);
        sessionRef.current = updated; setSession(updated); setStatus(updated.status);
        baselineRef.current = next; setBaseline(next); setForm((current) => current ? { ...next, ...current } : next);
        },
        media: [...pendingMediaSelections].map((slotId) => ({
          id: slotId,
          submit: deferredSubmitters.get(slotId) ?? (async () => false),
        })),
      });
      for (const slotId of result.mediaSucceeded) updatePendingMediaSelection(slotId, false);
      const mediaFailed = result.mediaFailed.length > 0;
      setLiveEditMode(mediaFailed);
      setSaveState(mediaFailed ? 'error' : 'saved');
      if (!mediaFailed) setReviewOpen(false);
    } catch (error) {
      setSaveError(parseStudioApiError(error)); setSaveState('error');
    } finally { saveInFlightRef.current = false; submitInFlightRef.current = false; }
  }, [baseline, deferredSubmitters, form, getIdToken, pendingMediaSelections, session, sessionId, taxonomy, updatePendingMediaSelection]);

  const sessionPhase = studioSessionPhase(
    session
      ? {
          status: session.status,
          is_available: session.is_available,
          published_at: session.published_at,
        }
      : { status },
  );
  const editorialStatus = creatorSessionEditorialStatus(session);
  const statusLabel =
    sessionPhase === 'offline'
      ? ts('offline')
      : editorialStatus
        ? tReview(editorialStatusLabelKey(editorialStatus) as never)
        : sessionPhase === 'unknown'
          ? status
          : ts(STATUS_PHASE_KEYS[sessionPhase]);

  const sessionTimestampDisplay = useMemo(() => {
    if (!session) return null;
    const formatted = formatSessionDate(session.updated_at ?? session.created_at, locale);
    if (!formatted) return null;
    return session.updated_at
      ? tSessions('updated', { date: formatted })
      : tSessions('created', { date: formatted });
  }, [session, locale, tSessions]);

  const updatedAtDisplay = useMemo(
    () => formatSessionDate(session?.updated_at ?? session?.created_at, locale),
    [session, locale],
  );

  const lastSavedLabel = useMemo(() => {
    if (isGuidedSessionMediaBlockingPublish(mediaActivity)) {
      if (mediaActivity.uploading) return t('mediaSaving');
      return t('mediaPending');
    }
    if (saveState === 'saving') return t('saving');
    if (saveState === 'saved') return t('detailsSaved');
    if (saveState === 'error') return t('saveFailed');
    return sessionTimestampDisplay;
  }, [mediaActivity, saveState, sessionTimestampDisplay, t]);

  const showInstructorReassignmentSection =
    !authorizationLost && sessionShowsInstructorReassignmentSection(guidedSessionOnBehalf, session);
  const canReassignInstructor =
    !authorizationLost && sessionAllowsInstructorReassignment(guidedSessionOnBehalf, session);
  const mediaProcessingBlocksReassignment = sessionMediaIsProcessing(session);
  const canCreateForSelf = canCreateGuidedSessionForSelf(
    studioCapabilities.guided_sessions,
    guidedSessionOnBehalf,
  );
  const selfInstructorName =
    user?.displayName?.trim() || user?.email?.split('@')[0] || user?.email || '';
  const instructorDisplay = session
    ? instructorDisplayForSession(session, guidedSessionOnBehalf.platformDisplayName)
    : { name: form?.instructor ?? '', photoUrl: null };

  const waitForAutosave = useCallback(async () => {
    const started = Date.now();
    while (saveInFlightRef.current && Date.now() - started < 8000) {
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
    return !saveInFlightRef.current;
  }, []);

  const flushPendingAutosave = useCallback(async (): Promise<StudioGuidedSession | null> => {
    if (saveMode === 'live') return sessionRef.current;
    if (!form || !baselineRef.current || saveMode === 'none') {
      return saveState === 'error' ? null : sessionRef.current;
    }
    const idle = await waitForAutosave();
    if (!idle) return null;
    if (saveState === 'error') return null;
    const currentBaseline = baselineRef.current;
    if (!currentBaseline) return null;
    const pendingPatch = buildGuidedSessionPatch(form, currentBaseline);
    if (liveAutosaveDecision(pendingPatch, blockedLivePatchRef.current) !== 'save') {
      return sessionRef.current;
    }

    setSaveState('saving');
    saveInFlightRef.current = true;
    setSaveError(null);
    try {
      const token = await getIdToken();
      const currentSession = sessionRef.current;
      const returnedToken = creatorReturnedPatchToken(currentSession);
      const updated = await updateGuidedSessionDraft(
        sessionId,
        returnedToken ? { ...pendingPatch, expected_updated_at: returnedToken } : pendingPatch,
        token,
      );
      const nextBaseline = applyAuthoringTaxonomyToForm(
        sessionToEditorForm(updated),
        updated,
        taxonomy,
      );
      baselineRef.current = nextBaseline;
      setBaseline(nextBaseline);
      sessionRef.current = updated;
      setSession(updated);
      setStatus(updated.status);
      setSaveState('saved');
      return updated;
    } catch (err) {
      if (err instanceof StudioApiError && err.status === 403) refresh();
      setSaveError(parseStudioApiError(err));
      setSaveState('error');
      return null;
    } finally {
      saveInFlightRef.current = false;
    }
  }, [
    form,
    getIdToken,
    refresh,
    saveMode,
    saveState,
    sessionId,
    taxonomy,
    waitForAutosave,
  ]);

  const onConfirmReassignment = useCallback(
    async (selection: OwnershipSelection) => {
      if (!session || reassignInFlightRef.current) return;
      if (!sessionAllowsInstructorReassignment(guidedSessionOnBehalf, session)) {
        setReassignError(tReassign('unsupported'));
        return;
      }
      if (
        isGuidedSessionMediaBlockingPublish(mediaActivity) ||
        sessionMediaIsProcessing(sessionRef.current ?? session)
      ) {
        setReassignError(tReassign('mediaBusy'));
        return;
      }
      reassignInFlightRef.current = true;
      setReassignBusy(true);
      setReassignError(null);
      setReassignSuccess(null);
      try {
        const savedSession = await flushPendingAutosave();
        if (!savedSession) {
          setReassignError(tReassign('saveFailed'));
          return;
        }
        const payload = buildReassignmentPayload(selection, serverSessionUpdatedAt(savedSession));
        if (!payload) {
          setReassignError(
            serverSessionUpdatedAt(savedSession)
              ? tReassign('instructorRequired')
              : tReassign('missingRevision'),
          );
          return;
        }
        const token = await getIdToken();
        const response = await reassignGuidedSessionInstructor(
          savedSession.id,
          payload,
          guidedSessionOnBehalf,
          token,
        );
        const updated = parseStudioGuidedSession(response);
        if (!updated) throw new StudioApiError('Invalid session payload.', 500, response);
        const authoritative = applyAuthoritativeReassignmentSession(updated);
        sessionRef.current = authoritative;
        setSession(authoritative);
        setStatus(authoritative.status);
        setForm((prev) => (prev ? applyAuthoritativeReassignmentForm(prev, authoritative) : prev));
        setBaseline((prev) => {
          const next = prev ? applyAuthoritativeReassignmentForm(prev, authoritative) : prev;
          baselineRef.current = next;
          return next;
        });
        setReassignOpen(false);
        setReassignSuccess(tReassign('success'));
        notifyGuidedSessionLibraryChanged();
      } catch (err) {
        const code = getStudioApiErrorCode(err);
        const blockReason = getStudioReassignmentBlockReason(err);
        const status = err instanceof StudioApiError ? err.status : null;
        const messageKey = reassignmentErrorMessageKey(
          code === 'media_processing' || blockReason === 'media_processing' ? 'media_processing' : code,
          status,
        );
        if (messageKey === 'permissionLost') {
          refresh();
          setAuthorizationLost(true);
          setReassignError(tReassign('permissionLost'));
        } else if (messageKey === 'staleRevision' || messageKey === 'notEligible') {
          setReassignError(tReassign(messageKey));
          try {
            const token = await getIdToken();
            const fresh = await getGuidedSession(sessionId, token);
            sessionRef.current = applyAuthoritativeReassignmentSession(fresh);
            setSession(fresh);
          } catch {
            /* Keep the editor state and the stale-revision message. */
          }
        } else if (messageKey) {
          setReassignError(tReassign(messageKey));
        } else {
          setReassignError(parseStudioApiError(err));
        }
      } finally {
        reassignInFlightRef.current = false;
        setReassignBusy(false);
      }
    },
    [
      flushPendingAutosave,
      getIdToken,
      guidedSessionOnBehalf,
      mediaActivity,
      refresh,
      session,
      sessionId,
      tReassign,
    ],
  );

  const workspaceReadiness = useMemo(() => {
    if (!session || !form) return null;
    return buildGuidedSessionWorkspaceReadiness(session, form, { mediaActivity });
  }, [session, form, mediaActivity]);

  const pendingReviewEntries = useMemo(() => {
    if (!liveEditMode || !form || !baseline) return [];
    const patch = buildLiveGuidedSessionPatch(form, baseline);
    if (form.description.trim() !== baseline.description.trim()) (patch as typeof patch & { description?: string }).description = form.description.trim();
    return liveEditReviewEntries(patch, baseline);
  }, [baseline, form, liveEditMode]);

  if (loading) {
    return (
      <p className="studio-form-page__status" role="status">
        {t('loadingSession')}
      </p>
    );
  }

  if (loadError) {
    return (
      <div className="studio-session-list__empty" role="alert">
        <p className="studio-form__error">{loadError}</p>
        {loadErrorStatus === 403 || loadErrorStatus === 404 ? (
          <Link href="/studio" className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('back')}
          </Link>
        ) : null}
      </div>
    );
  }

  if (!form || !session) {
    return null;
  }

  const durationFromMedia = isGuidedSessionDurationFromMedia(session);
  const durationMediaSource = guidedSessionDurationMediaSource(session);
  const durationLabel = guidedSessionDurationDisplayLabel(session, form);

  return (
    <CreatorWorkspace
      title={form.title}
      status={sessionPhase === 'offline' ? 'offline' : status}
      statusLabel={statusLabel}
      lastSavedLabel={lastSavedLabel}
      saveState={saveState}
      activeSection={activeSection}
      onSectionChange={setActiveSection}
      readiness={isEditable ? workspaceReadiness : null}
      welcomeMessage={welcomeVisible && isEditable ? t('welcomeHint') : null}
      onDismissWelcome={dismissWelcome}
      notice={sessionPhase === 'offline' ? (
        <p className="creator-workspace__offline-notice" role="status">
          {liveEditMode ? t('offlineEditingNote') : t('offlinePublicNote')}
        </p>
      ) : null}
      identity={
        <>
          {canEditLiveMetadata ? (
            <div className="creator-workspace__live-edit-actions" aria-label={t('publishedEditActions')}>
              {!liveEditMode ? (
                <button type="button" className="studio-form__submit" onClick={() => setLiveEditMode(true)}>{t('editPractice')}</button>
              ) : <>
                <p className="creator-workspace__section-note">{sessionPhase === 'offline' ? t('offlineEditingNote') : t('liveDetailsNote')}{liveHasChanges && form.description !== baseline?.description ? ` ${t('descriptionSafetyNotice')}` : ''}</p>
                <button type="button" className="studio-form__submit" disabled={(!liveHasChanges && pendingMediaSelections.size === 0) || saveState === 'saving'} onClick={() => void savePublishedChanges()}>{t('reviewChanges')}</button>
                <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--ghost" disabled={saveState === 'saving' || mediaActivity.uploading} onClick={() => { if (liveHasChanges || pendingMediaSelections.size) setCancelReviewOpen(true); else setLiveEditMode(false); }}>{t('cancelChanges')}</button>
              </>}
            </div>
          ) : null}
          {showInstructorReassignmentSection ? (
            <GuidedSessionInstructorSection
              name={instructorDisplay.name || form.instructor}
              photoUrl={instructorDisplay.photoUrl}
              canChange
              disabled={
                !canReassignInstructor ||
                reassignBusy ||
                saveState === 'saving' ||
                isGuidedSessionMediaBlockingPublish(mediaActivity) ||
                mediaProcessingBlocksReassignment
              }
              processingNote={
                mediaProcessingBlocksReassignment || session.reassignment_block_reason === 'media_processing'
                  ? tReassign('mediaProcessing')
                  : null
              }
              onChange={() => {
                if (!canReassignInstructor) return;
                setReassignError(null);
                setReassignSuccess(null);
                setReassignOpen(true);
              }}
            />
          ) : shouldShowOwnershipIndicator(session) ? (
            <GuidedSessionOwnershipIndicator
              ownership={session.ownership}
              platformDisplayName={guidedSessionOnBehalf.platformDisplayName}
              fallbackInstructorName={form.instructor}
            />
          ) : null}
          {reassignSuccess ? (
            <p className="studio-instructor-identity__success" role="status">
              {reassignSuccess}
            </p>
          ) : null}
        </>
      }
    >
      {creatorSessionIsRejected(session) ? (
        <section className="studio-cr-creator-banner studio-cr-creator-banner--rejected" role="status">
          <p className="studio-cr-creator-banner__title">{tReview('creator.rejectedTitle')}</p>
          {session.editorial?.feedback ? (
            <p className="studio-cr-prose">{session.editorial.feedback}</p>
          ) : null}
        </section>
      ) : null}
      {editorialStatus === 'changes_requested' ? (
        <section className="studio-cr-creator-banner" role="status">
          <p className="studio-cr-creator-banner__title">{tReview('editorialStatus.changesRequested')}</p>
          {session.editorial?.feedback ? (
            <p className="studio-cr-prose">{session.editorial.feedback}</p>
          ) : null}
          {session.editorial?.can_edit ? (
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setActiveSection('content')}
            >
              {tReview('creator.updatePractice')}
            </button>
          ) : null}
        </section>
      ) : null}
      {session.editorial?.history?.length ? (
        <section className="studio-cr-panel studio-cr-panel--history" aria-label={tReview('history.title')}>
          <details>
            <summary className="studio-cr-panel__toggle">{tReview('history.title')}</summary>
            <div className="studio-cr-panel__body">
              <ol className="studio-cr-timeline">
                {session.editorial.history.map((event, index) => (
                  <li key={`${event.kind}-${event.created_at ?? index}`} className="studio-cr-timeline__item">
                    <p className="studio-cr-timeline__title">
                      {tReview(historyEventLabelKey(event.kind) as never)}
                    </p>
                    {event.message ? <p className="studio-cr-timeline__body">{event.message}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          </details>
        </section>
      ) : null}

      <GuidedSessionInstructorReassignDialog
        open={reassignOpen}
        access={guidedSessionOnBehalf}
        current={currentReassignmentSelection(session)}
        currentName={instructorDisplay.name || form.instructor}
        currentPhotoUrl={instructorDisplay.photoUrl}
        currentPublicCredit={form.instructor || session.instructor || ''}
        selfName={selfInstructorName}
        allowSelf={canCreateForSelf}
        busy={reassignBusy}
        error={reassignError}
        onCancel={() => {
          if (!reassignBusy) setReassignOpen(false);
        }}
        onConfirm={(selection) => {
          void onConfirmReassignment(selection);
        }}
        onAuthorizationLost={() => {
          refresh();
          setAuthorizationLost(true);
          setReassignError(tReassign('permissionLost'));
        }}
      />

      {activeSection === 'overview' ? (
        <WorkspaceOverview
          title={form.title}
          description={form.description}
          durationLabel={durationLabel}
          durationFromMedia={durationFromMedia}
          durationMediaSource={durationMediaSource}
          statusLabel={statusLabel}
          lastUpdated={updatedAtDisplay}
          creator={form.instructor}
          draftIncomplete={isEditable && workspaceReadiness ? !workspaceReadiness.publishable : false}
        />
      ) : null}

      {activeSection === 'content' ? (
        <section className="creator-workspace__section" aria-labelledby="workspace-content-heading">
          <h2 id="workspace-content-heading" className="visually-hidden">
            {t('contentAria')}
          </h2>
          {canEditDraft || canEditLiveMetadata ? (
            <p className="creator-workspace__section-lede">{canEditDraft ? t('contentAutosaved') : liveEditMode ? t('liveManualSave') : t('contentReadonly')}</p>
          ) : (
            <p className="creator-workspace__section-lede">{t('contentReadonly')}</p>
          )}
          {saveError ? (
            <p className="studio-form__error" role="alert">
              {saveError}
            </p>
          ) : null}
          <GuidedSessionFormFields
            form={form}
            durationFromMedia={durationFromMedia}
            durationMediaSource={durationMediaSource}
            taxonomy={taxonomy}
            taxonomyLoading={taxonomyLoading}
            taxonomyError={taxonomyError}
            disabled={!canEditDraft && (!canEditLiveMetadata || !liveEditMode)}
            instructorLocked={canEditLiveMetadata || instructorCreditIsLocked(session)}
            isFieldDisabled={(field) =>
              field === 'description' && canEditLiveMetadata && liveEditMode
                ? false
                : (field === 'instructor' && instructorCreditIsLocked(session)) ||
                  isGuidedSessionFieldDisabled(field, capabilities)
            }
            timeSuitabilityError={timeSuitabilityError}
            categoryChangeNotice={
              form.usesLibraryTopics &&
              baseline &&
              form.practice !== baseline.practice &&
              (baseline.libraryTopics.length > 0 ||
                baseline.internalClassificationCodes.length > 0)
                ? tf('categoryChangeNotice')
                : null
            }
            onChange={onFieldChange}
            onTimeSuitabilityChange={onTimeSuitabilityChange}
            onLibraryTopicToggle={onLibraryTopicToggle}
          />
        </section>
      ) : null}

      {workspaceReadiness ? (
        <GuidedSessionWorkspaceTabs
          activeSection={activeSection}
          session={session}
          form={form}
          sessionId={sessionId}
          status={status}
          readiness={workspaceReadiness}
          isEditable={isEditable}
          canReplaceLiveMedia={capabilities.canReplaceLiveMedia}
          canReplaceLiveCover={capabilities.canReplaceLiveCover}
          directUploadEnabled={guidedMediaDirectUploadEnabled}
          onPendingSelectionChange={updatePendingMediaSelection}
          onSlotDeferredSelectionChange={updatePendingMediaSelection}
          onSubmitDeferredSelection={registerDeferredSubmitter}
          onRequestReview={() => setReviewOpen(true)}
          onNavigateMedia={() => setActiveSection('media')}
          allowOffsetEdit={canEditLiveMetadata && liveEditMode}
          cancelSelectionVersion={cancelSelectionVersion}
          onOffsetChange={(mediaKind, seconds) => setForm((prev) => prev ? { ...prev, [mediaKind === 'audio' ? 'practiceStartAudioSeconds' : 'practiceStartVideoSeconds']: seconds } : prev)}
          onSessionUpdated={onSessionUpdated}
          onSessionPublished={onSessionPublished}
          onSessionResubmitted={onSessionPublished}
          onMediaActivityChange={setMediaActivity}
          mediaBusy={
            isGuidedSessionMediaBlockingPublish(mediaActivity) ||
            saveState === 'saving' ||
            saveState === 'error'
          }
          submitForApproval={
            session.created_on_behalf === true ||
            session.ownership?.kind === 'instructor' ||
            session.ownership?.kind === 'platform'
          }
        />
      ) : null}
      <StudioConfirmDialog
        open={reviewOpen}
        title={t('publishedReviewTitle')}
        message=""
        cancelLabel={t('backToEditing')}
        confirmLabel={guidedMediaDirectUploadEnabled && pendingMediaSelections.size ? pendingReviewEntries.length ? t('saveAndSubmitForApproval') : t('submitForApproval') : t('saveMetadataNow')}
        confirmBusy={saveState === 'saving'}
        confirmBusyLabel={t('saving')}
        dialogClassName="studio-confirm-dialog--review"
        onCancel={() => setReviewOpen(false)}
        onConfirm={() => void confirmPublishedChanges()}
      >
        <div className="studio-confirm-dialog__text creator-workspace__review-content">
          {sessionPhase === 'offline' ? <p className="creator-workspace__offline-notice">{t('offlineReviewNote')}</p> : null}
          {pendingReviewEntries.length ? <section><h4>{t('reviewImmediateGroup')}</h4><ul>{pendingReviewEntries.map((entry, index) => <li key={`${entry.field}-${index}`}><strong>{entry.field === 'practiceStartAudioLabel' || entry.field === 'practiceStartVideoLabel' ? tMedia(entry.field as never) : tf(entry.field as never)}</strong>{entry.field === 'description' ? <details><summary>{t('showComparison')}</summary><p>{entry.previous} → {entry.next}</p></details> : <p>{entry.previous} → {entry.next}</p>}</li>)}</ul></section> : null}
          {pendingMediaSelections.size ? <section><h4>{t(guidedMediaDirectUploadEnabled ? 'reviewApprovalMediaGroup' : 'reviewImmediateMediaGroup')}</h4><p>{t('reviewSelectedMedia', { count: pendingMediaSelections.size })}</p></section> : null}
          {pendingReviewEntries.some((entry) => entry.field === 'description') ? <section><h4>{t('reviewSafetyGroup')}</h4><p>{t('descriptionSafetyNotice')}</p></section> : null}
        </div>
      </StudioConfirmDialog>
      <StudioConfirmDialog
        open={cancelReviewOpen}
        title={t('cancelPublishedEditTitle')}
        message={t('discardChangesConfirm')}
        cancelLabel={t('backToEditing')}
        confirmLabel={t('cancelChanges')}
        onCancel={() => setCancelReviewOpen(false)}
        onConfirm={() => { if (baseline) setForm(baseline); setCancelSelectionVersion((value) => value + 1); setPendingMediaSelections(new Set()); setDeferredSubmitters(new Map()); setLiveEditMode(false); setSaveError(null); setCancelReviewOpen(false); }}
      />
    </CreatorWorkspace>
  );
}
