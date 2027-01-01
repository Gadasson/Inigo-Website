'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import ContentReviewHistoryPanel from '@/components/studio/content-review/ContentReviewHistoryPanel';
import ContentReviewLifecycleDialog from '@/components/studio/content-review/ContentReviewLifecycleDialog';
import ContentReviewMediaPreview from '@/components/studio/content-review/ContentReviewMediaPreview';
import ContentReviewMediaReplacementPanel from '@/components/studio/content-review/ContentReviewMediaReplacementPanel';
import ContentReviewMetadataStep from '@/components/studio/content-review/ContentReviewMetadataStep';
import ContentReviewNotesPanel from '@/components/studio/content-review/ContentReviewNotesPanel';
import ContentReviewPracticeFlowStep from '@/components/studio/content-review/ContentReviewPracticeFlowStep';
import ContentReviewPublishSuccess from '@/components/studio/content-review/ContentReviewPublishSuccess';
import ContentReviewReadinessPanel from '@/components/studio/content-review/ContentReviewReadinessPanel';
import ContentReviewSafetyStep from '@/components/studio/content-review/ContentReviewSafetyStep';
import ContentReviewSummaryStep from '@/components/studio/content-review/ContentReviewSummaryStep';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import StudioOverflowMenu from '@/components/studio/StudioOverflowMenu';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
import {
  buildContentReviewPublishBody,
  approveContentReviewSession,
  fetchContentReviewHistory,
  fetchContentReviewSession,
  mergeContentReviewMediaReplacementRefresh,
  overlayEditorialPermittedActions,
  parseContentReviewApiFailure,
  publishContentReviewSession,
  rejectContentReviewSession,
  requestContentReviewChanges,
  restoreContentReviewSession,
  startContentReviewSession,
  takeContentReviewSessionOffline,
  type ContentReviewIssue,
  type ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import type { EditorialMetadataResponse } from '@/lib/api/studioContentReviewEditorial';
import type { PracticeFlowResponse } from '@/lib/api/studioContentReviewEditorial';
import {
  contentReviewPracticeLeadName,
  contentReviewUploaderName,
  formatContentReviewDuration,
  humanizeToken,
  resolveContentReviewReturnTo,
  reviewStatusLabelKey,
} from '@/lib/studio/contentReviewEditor';
import {
  buildRejectBody,
  buildRequestChangesBody,
  canAddEditorialNote,
  canRejectSession,
  canRequestChanges,
  canStartReview,
  assignedLastReviewerLabel,
  editorialStatusFromDetail,
  editorialStatusLabelKey,
  hasApprovalLifecycleContract,
  isPostPublicationReviewStatus,
  latestCreatorResponse,
  isBlankFeedback,
  lifecycleErrorMessageKey,
  managementStatusPresentation,
  reviewerCanApprove,
  reviewerCanTakeOffline,
  shouldReconcileUncertainEditorialMutation,
} from '@/lib/studio/contentReviewLifecycle';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  buildPublishGate,
  hasPhase4APublicationContract,
  isSuccessfulPublication,
  publicationContractFromDetail,
  publicationErrorMessageKey,
  publicationFingerprint,
  publicationTokens,
  shouldReconcileUncertainPublish,
  type ContentReviewPublicationWorkspaceState,
} from '@/lib/studio/contentReviewPublication';
import {
  CONTENT_REVIEW_STEPS,
  CONTENT_REVIEW_STEP_LABEL_KEYS,
  parseContentReviewStep,
  type ContentReviewStepId,
} from '@/lib/studio/contentReviewSteps';
import {
  mergePracticeFlowSavedDetail,
  practiceFlowResponseIsAuthoritative,
  shouldApplyWorkspaceRefresh,
} from '@/lib/studio/contentReviewPracticeFlowWorkspace';
import {
  isContentReviewWorkspaceDirty,
  nextSessionConcurrencyToken,
} from '@/lib/studio/contentReviewWorkspace';

type Props = {
  sessionId: string;
};

function MetaRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="studio-cr-meta__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function ContentReviewWorkspace({ sessionId }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { getIdToken } = useAuth();
  const [detail, setDetail] = useState<ContentReviewSessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [step, setStep] = useState<ContentReviewStepId>(() =>
    parseContentReviewStep(searchParams.get('step')),
  );
  const [concurrencyToken, setConcurrencyToken] = useState('');
  const [dirtyDetails, setDirtyDetails] = useState(false);
  const [dirtyPractice, setDirtyPractice] = useState(false);
  const [dirtySafety, setDirtySafety] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [savingPractice, setSavingPractice] = useState(false);
  const [savingSafety, setSavingSafety] = useState(false);
  const [conflictDetails, setConflictDetails] = useState(false);
  const [conflictPractice, setConflictPractice] = useState(false);
  const [conflictSafety, setConflictSafety] = useState(false);
  const [publishIssues, setPublishIssues] = useState<ContentReviewIssue[]>([]);
  const [pendingStep, setPendingStep] = useState<ContentReviewStepId | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedDetail, setPublishedDetail] = useState<ContentReviewSessionDetail | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    step: ContentReviewStepId;
    fields?: string[];
  } | null>(null);
  const publishingLock = useRef(false);
  const fingerprintRef = useRef<string | null>(null);
  const lifecycleLock = useRef(false);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [mediaReplacementNotice, setMediaReplacementNotice] = useState('');
  const [creatorResponse, setCreatorResponse] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecycleMessage, setLifecycleMessage] = useState<string | null>(null);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [rejectConfirmed, setRejectConfirmed] = useState(false);
  const [pendingLifecycle, setPendingLifecycle] = useState<
    'start' | 'request' | 'reject' | null
  >(null);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [publicationStatePending, setPublicationStatePending] = useState(false);
  const publicationRefreshGeneration = useRef(0);

  const backHref = resolveContentReviewReturnTo(searchParams.get('returnTo'));
  const anyDirty = isContentReviewWorkspaceDirty({
    details: dirtyDetails,
    practice: dirtyPractice,
    safety: dirtySafety,
  });
  useStudioUnsavedFlag('content-review-workspace', anyDirty);
  const workspaceState = useMemo<ContentReviewPublicationWorkspaceState>(
    () => ({
      dirtyDetails,
      dirtyPractice,
      dirtySafety,
      savingDetails,
      savingPractice,
      savingSafety,
      conflictDetails,
      conflictPractice,
      conflictSafety,
      publicationStatePending,
    }),
    [
      conflictDetails,
      conflictPractice,
      conflictSafety,
      dirtyDetails,
      dirtyPractice,
      dirtySafety,
      publicationStatePending,
      savingDetails,
      savingPractice,
      savingSafety,
    ],
  );

  const refreshPublicationState = useCallback(async () => {
    const issuedAt = publicationRefreshGeneration.current;
    const token = await getIdToken();
    const payload = await fetchContentReviewSession(sessionId, token);
    if (!shouldApplyWorkspaceRefresh(issuedAt, publicationRefreshGeneration.current)) {
      return payload;
    }
    setDetail(payload);
    setConcurrencyToken(
      payload.publication.concurrency?.expected_updated_at ||
        payload.publication.updated_at ||
        '',
    );
    setPublicationStatePending(false);
    return payload;
  }, [getIdToken, sessionId]);

  useEffect(() => {
    const next = parseContentReviewStep(searchParams.get('step'));
    setStep(next);
  }, [searchParams]);

  useEffect(() => {
    setConfirmed(false);
    setPublishError(null);
    setPublishIssues([]);
    setPublishedDetail(null);
    setPublicationStatePending(false);
    publicationRefreshGeneration.current += 1;
    fingerprintRef.current = null;
    publishingLock.current = false;
    setPublishing(false);
    setLifecycleMessage(null);
    setMediaReplacementNotice('');
    setLifecycleError(null);
    setRequestOpen(false);
    setRejectOpen(false);
    setRejectConfirmed(false);
    setOfflineOpen(false);
    setRestoreOpen(false);
    setNoteDraft('');
    setCreatorResponse(null);
    lifecycleLock.current = false;
    setLifecycleBusy(false);
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setForbidden(false);
      setNotFound(false);
      try {
        const token = await getIdToken();
        const payload = await fetchContentReviewSession(sessionId, token);
        if (cancelled) return;
        setDetail(payload);
        setConcurrencyToken(payload.publication.concurrency?.expected_updated_at || '');
      } catch (err) {
        if (cancelled) return;
        const failure = parseContentReviewApiFailure(err);
        if (failure.status === 403 || failure.code === 'permission_denied') {
          setForbidden(true);
        } else if (failure.status === 404 || failure.code === 'not_found') {
          setNotFound(true);
        }
        setError(failure.detail);
        setDetail(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, sessionId, reloadKey]);

  useEffect(() => {
    if (!detail) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getIdToken();
        const payload = await fetchContentReviewHistory(detail.id, token);
        if (cancelled) return;
        setCreatorResponse(latestCreatorResponse(payload.history));
      } catch {
        if (!cancelled) setCreatorResponse(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail, getIdToken, historyReloadKey]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!anyDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  useEffect(() => {
    if (!detail) return;
    const contract = publicationContractFromDetail(detail);
    const nextFingerprint = publicationFingerprint({
      sessionId,
      contract,
      detail,
    });
    if (fingerprintRef.current && fingerprintRef.current !== nextFingerprint) {
      setConfirmed(false);
    }
    fingerprintRef.current = nextFingerprint;
  }, [detail, sessionId]);

  useEffect(() => {
    if (conflictDetails || conflictPractice || conflictSafety) {
      setConfirmed(false);
    }
  }, [conflictDetails, conflictPractice, conflictSafety]);

  useEffect(() => {
    if (!focusRequest || step !== focusRequest.step) return;
    const handle = window.setTimeout(() => {
      const root = document.querySelector(`[data-cr-step="${focusRequest.step}"]`);
      const field = focusRequest.fields?.[0];
      const target =
        (field
          ? (root?.querySelector(`[data-cr-field="${field}"]`) as HTMLElement | null)
          : null) ??
        (root?.querySelector('input, textarea, select, button') as HTMLElement | null) ??
        (root?.querySelector('h2') as HTMLElement | null);
      target?.focus();
      setFocusRequest(null);
    }, 50);
    return () => window.clearTimeout(handle);
  }, [focusRequest, step]);

  const requestStepChange = useCallback(
    (next: ContentReviewStepId, fields?: string[]) => {
      if (next === step) {
        if (fields?.length) setFocusRequest({ step: next, fields });
        return;
      }
      // Editors stay mounted, so local work survives in-workspace step changes.
      setStep(next);
      setFocusRequest({ step: next, fields });
    },
    [step],
  );

  const requestLeaveWorkspace = useCallback(
    (href: string) => {
      if (!anyDirty) {
        router.push(href);
        return;
      }
      setPendingStep(null);
      setPendingHref(href);
      setLeaveOpen(true);
    },
    [anyDirty, router],
  );

  const applyMetadataSaved = useCallback(
    (payload: EditorialMetadataResponse) => {
      setConcurrencyToken(payload.concurrency.expected_updated_at);
      setConfirmed(false);
      setDetail((current) => {
        if (!current) return current;
        return {
          ...current,
          creator_metadata: {
            ...current.creator_metadata,
            title: payload.values.title,
            description: payload.values.description,
            duration: payload.values.duration,
            duration_minutes: payload.values.duration_minutes,
            duration_seconds: payload.values.duration_seconds,
            difficulty: payload.values.difficulty,
            access_tier: payload.values.access_tier,
            category: payload.values.category,
            primary_category: payload.values.primary_category,
            instructor: payload.values.instructor,
            environment: payload.values.environment,
            background_music: payload.values.background_music,
            background_music_creator: payload.values.background_music_creator,
            language: payload.values.language,
            sound_gender: payload.values.sound_gender,
            tags: payload.values.tags,
            time_suitability: payload.values.time_suitability,
            practice_start_audio_seconds: payload.values.practice_start_audio_seconds,
            practice_start_video_seconds: payload.values.practice_start_video_seconds,
          },
          editorial_metadata: {
            ...current.editorial_metadata,
            access_tier: payload.values.access_tier,
          },
          taxonomy: {
            ...current.taxonomy,
            primary_category: payload.values.primary_category,
            category: payload.values.category,
            sub_category_codes: payload.values.sub_category_codes,
            library_topic_codes: payload.values.library_topic_codes,
          },
          safety: {
            ...current.safety,
            safety_review_state:
              payload.safety_invalidation?.current_safety_review_state ??
              payload.safety.safety_review_state ??
              current.safety.safety_review_state,
            safety_reviewed_at:
              payload.safety.safety_reviewed_at ?? current.safety.safety_reviewed_at,
          },
          readiness: payload.readiness,
          publication: {
            ...current.publication,
            updated_at: payload.concurrency.expected_updated_at,
          },
          permissions: payload.permissions,
          editorial_status:
            payload.editorial_status ??
            payload.editorial?.editorial_status ??
            current.editorial_status,
          editorial: overlayEditorialPermittedActions(
            payload.editorial ?? current.editorial,
            payload.permitted_actions,
          ),
        };
      });
      void refreshPublicationState().catch(() => {
        // Keep the saved local state; publication remains gated until a later refresh.
      });
    },
    [refreshPublicationState],
  );

  const applyPracticeFlowSaved = useCallback(
    (payload: PracticeFlowResponse) => {
      publicationRefreshGeneration.current += 1;
      setConcurrencyToken(payload.concurrency.expected_updated_at);
      setConfirmed(false);
      const authoritative = practiceFlowResponseIsAuthoritative(payload);
      setPublicationStatePending(!authoritative);
      setDetail((current) => {
        if (!current) return current;
        return mergePracticeFlowSavedDetail(current, payload);
      });
      if (authoritative) return;
      void refreshPublicationState().catch(() => {
        // Keep publication blocked while the follow-up detail GET is unresolved.
      });
    },
    [refreshPublicationState],
  );

  const applySafetyUpdated = useCallback(
    (payload: {
      assignments: ContentReviewSessionDetail['safety']['assignments'];
      safety_review_state: string | null;
      safety_reviewed_at: string | null;
      catalog_revision: number | null;
      readiness: ContentReviewSessionDetail['readiness'];
      session_updated_at?: string | null;
    }) => {
      setConfirmed(false);
      setConcurrencyToken((current) =>
        nextSessionConcurrencyToken(current, payload.session_updated_at),
      );
      setDetail((current) => {
        if (!current) return current;
        const nextUpdatedAt = nextSessionConcurrencyToken(
          current.publication.updated_at ?? '',
          payload.session_updated_at,
        );
        return {
          ...current,
          safety: {
            ...current.safety,
            assignments: payload.assignments,
            safety_review_state: payload.safety_review_state,
            safety_reviewed_at: payload.safety_reviewed_at,
            active_assignment_count: payload.assignments.length,
            catalog_revision: payload.catalog_revision,
          },
          readiness: payload.readiness,
          publication: {
            ...current.publication,
            updated_at: nextUpdatedAt || current.publication.updated_at,
          },
        };
      });
      void refreshPublicationState().catch(() => {
        // Keep the saved local state; publication remains gated until a later refresh.
      });
    },
    [refreshPublicationState],
  );

  const applyLifecycleDetail = useCallback(
    (payload: ContentReviewSessionDetail) => {
      publicationRefreshGeneration.current += 1;
      setDetail(payload);
      setConcurrencyToken(payload.publication.concurrency?.expected_updated_at || '');
      setConfirmed(false);
      setPublicationStatePending(false);
      setHistoryReloadKey((value) => value + 1);
    },
    [],
  );

  const applyMediaReplacementRefresh = useCallback(
    (payload: ContentReviewSessionDetail) => {
      setDetail((current) =>
        current ? mergeContentReviewMediaReplacementRefresh(current, payload) : current,
      );
    },
    [],
  );

  const reconcileLifecycleFailure = useCallback(
    async (err: unknown) => {
      const failure = parseContentReviewApiFailure(err);
      setLifecycleError(
        failure.code
          ? t(lifecycleErrorMessageKey(failure.code) as never)
          : failure.detail,
      );
      if (
        shouldReconcileUncertainEditorialMutation(err) ||
        failure.code === 'stale_session_revision' ||
        failure.code === 'safety_guidance_changed' ||
        failure.code === 'lifecycle_not_eligible' ||
        failure.code === 'already_rejected' ||
        failure.code === 'already_published' ||
        failure.code === 'approval_required' ||
        failure.code === 'approval_stale' ||
        failure.code === 'not_previously_published' ||
        failure.code === 'flow_reconfirmation_required' ||
        failure.code === 'publication_prerequisites_missing' ||
        failure.code === 'safety_review_incomplete' ||
        failure.code === 'flow_decision_invalid'
      ) {
        try {
          const refreshed = await refreshPublicationState();
          setConfirmed(false);
          setHistoryReloadKey((value) => value + 1);
          return refreshed;
        } catch {
          return null;
        }
      }
      return null;
    },
    [refreshPublicationState, t],
  );

  const runLifecycleAction = useCallback(
    async (action: 'start' | 'request' | 'reject') => {
      if (!detail || lifecycleLock.current) return;
      if (anyDirty) {
        setPendingLifecycle(action === 'start' ? null : action);
        setLeaveOpen(true);
        return;
      }
      const expected =
        concurrencyToken ||
        detail.publication.concurrency?.expected_updated_at ||
        '';
      lifecycleLock.current = true;
      setLifecycleBusy(true);
      setLifecycleError(null);
      try {
        const token = await getIdToken();
        let payload: ContentReviewSessionDetail;
        if (action === 'start') {
          payload = await startContentReviewSession(
            detail.id,
            expected ? { expected_updated_at: expected } : {},
            token,
          );
          applyLifecycleDetail(payload);
          setLifecycleMessage(t('lifecycle.startSuccess'));
        } else if (action === 'request') {
          payload = await requestContentReviewChanges(
            detail.id,
            buildRequestChangesBody(requestFeedback, expected),
            token,
          );
          applyLifecycleDetail(payload);
          setRequestOpen(false);
          setRequestFeedback('');
          setLifecycleMessage(t('lifecycle.requestSuccess'));
        } else {
          const rejectBody = buildRejectBody(rejectFeedback, expected, rejectConfirmed);
          if (!rejectBody || isBlankFeedback(rejectFeedback)) return;
          payload = await rejectContentReviewSession(detail.id, rejectBody, token);
          applyLifecycleDetail(payload);
          setRejectOpen(false);
          setRejectFeedback('');
          setRejectConfirmed(false);
          setLifecycleMessage(t('lifecycle.rejectSuccess'));
        }
      } catch (err) {
        await reconcileLifecycleFailure(err);
      } finally {
        lifecycleLock.current = false;
        setLifecycleBusy(false);
      }
    },
    [
      anyDirty,
      applyLifecycleDetail,
      concurrencyToken,
      detail,
      getIdToken,
      reconcileLifecycleFailure,
      rejectConfirmed,
      rejectFeedback,
      requestFeedback,
      t,
    ],
  );

  const handlePublish = useCallback(async () => {
    if (!detail || publishingLock.current) return;
    const contract = publicationContractFromDetail(detail);
    const gate = buildPublishGate({
      contract,
      permissions: detail.permissions,
      editorial: detail.editorial,
      confirmed,
      workspace: workspaceState,
      publishing,
    });
    if (!gate.enabled) return;
    const tokens = publicationTokens(contract);
    if (!tokens) return;
    publishingLock.current = true;
    setPublishing(true);
    setPublishError(null);
    setPublishIssues([]);
    try {
      const token = await getIdToken();
      const payload = await publishContentReviewSession(
        detail.id,
        buildContentReviewPublishBody(tokens),
        token,
      );
      if (!isSuccessfulPublication(payload)) {
        publicationRefreshGeneration.current += 1;
        setDetail(payload);
        setConfirmed(false);
        setPublishError(t('publication.errors.uncertain'));
        return;
      }
      publicationRefreshGeneration.current += 1;
      setDetail(payload);
      setPublishedDetail(payload);
      setConfirmed(false);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      setConfirmed(false);
      if (failure.issues.length > 0) {
        setPublishIssues(failure.issues);
      }
      if (failure.readiness) {
        setDetail((current) => {
          if (!current) return current;
          const nextPublication =
            failure.readiness?.publication &&
            hasPhase4APublicationContract(failure.readiness.publication)
              ? {
                  ...current.publication,
                  ...failure.readiness.publication,
                }
              : current.publication;
          return {
            ...current,
            readiness: failure.readiness ?? current.readiness,
            publication: nextPublication,
          };
        });
      }
      if (shouldReconcileUncertainPublish(err) || failure.code === 'already_published') {
        try {
          const refreshed = await refreshPublicationState();
          if (isSuccessfulPublication(refreshed) && failure.code === 'already_published') {
            setPublishError(t('publication.errors.already_published'));
          } else if (isSuccessfulPublication(refreshed) && shouldReconcileUncertainPublish(err)) {
            setPublishedDetail(refreshed);
            return;
          } else {
            setPublishError(
              t(publicationErrorMessageKey(failure.code) as never),
            );
          }
        } catch {
          setPublishError(t('publication.errors.uncertain'));
        }
      } else {
        setPublishError(t(publicationErrorMessageKey(failure.code) as never));
      }
      if (
        failure.code === 'stale_session_revision' ||
        failure.code === 'safety_guidance_changed' ||
        failure.code === 'publication_prerequisites_missing' ||
        failure.code === 'flow_decision_invalid' ||
        failure.code === 'safety_review_incomplete' ||
        failure.code === 'lifecycle_not_eligible' ||
        failure.code === 'lifecycle_ambiguous' ||
        failure.code === 'approval_required' ||
        failure.code === 'approval_stale' ||
        failure.code === 'flow_reconfirmation_required'
      ) {
        try {
          await refreshPublicationState();
        } catch {
          // Keep the consumed error details if the refresh fails.
        }
      }
    } finally {
      publishingLock.current = false;
      setPublishing(false);
    }
  }, [
    confirmed,
    detail,
    getIdToken,
    publishing,
    refreshPublicationState,
    t,
    workspaceState,
  ]);

  const sessionConcurrencyToken = useCallback(() => {
    if (!detail) return '';
    return (
      concurrencyToken ||
      detail.publication.concurrency?.expected_updated_at ||
      ''
    );
  }, [concurrencyToken, detail]);

  const handleApproveWithoutPublishing = useCallback(async () => {
    if (!detail || lifecycleLock.current) return;
    if (anyDirty) {
      setLeaveOpen(true);
      return;
    }
    const expected = sessionConcurrencyToken();
    if (!expected || !reviewerCanApprove(detail.editorial)) return;
    lifecycleLock.current = true;
    setLifecycleBusy(true);
    setLifecycleError(null);
    try {
      const token = await getIdToken();
      const payload = await approveContentReviewSession(
        detail.id,
        { expected_updated_at: expected },
        token,
      );
      applyLifecycleDetail(payload);
      setLifecycleMessage(t('lifecycle.approveSuccess'));
    } catch (err) {
      await reconcileLifecycleFailure(err);
    } finally {
      lifecycleLock.current = false;
      setLifecycleBusy(false);
    }
  }, [
    anyDirty,
    applyLifecycleDetail,
    detail,
    getIdToken,
    reconcileLifecycleFailure,
    sessionConcurrencyToken,
    t,
  ]);

  const handleTakeOffline = useCallback(async () => {
    if (!detail || lifecycleLock.current) return;
    if (anyDirty) {
      setLeaveOpen(true);
      return;
    }
    const expected = sessionConcurrencyToken();
    if (!expected || !reviewerCanTakeOffline(detail.editorial)) return;
    lifecycleLock.current = true;
    setLifecycleBusy(true);
    setLifecycleError(null);
    try {
      const token = await getIdToken();
      const payload = await takeContentReviewSessionOffline(
        detail.id,
        { expected_updated_at: expected },
        token,
      );
      applyLifecycleDetail(payload);
      setOfflineOpen(false);
      setLifecycleMessage(t('lifecycle.offlineSuccess'));
    } catch (err) {
      await reconcileLifecycleFailure(err);
    } finally {
      lifecycleLock.current = false;
      setLifecycleBusy(false);
    }
  }, [
    anyDirty,
    applyLifecycleDetail,
    detail,
    getIdToken,
    reconcileLifecycleFailure,
    sessionConcurrencyToken,
    t,
  ]);

  const handleRestore = useCallback(async () => {
    if (!detail || publishingLock.current) return;
    const contract = publicationContractFromDetail(detail);
    const tokens = publicationTokens(contract);
    if (!tokens) return;
    publishingLock.current = true;
    setPublishing(true);
    setPublishError(null);
    try {
      const token = await getIdToken();
      const payload = await restoreContentReviewSession(
        detail.id,
        buildContentReviewPublishBody(tokens),
        token,
      );
      applyLifecycleDetail(payload);
      setRestoreOpen(false);
      setLifecycleMessage(t('restore.success'));
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      setPublishError(
        failure.code
          ? t(publicationErrorMessageKey(failure.code) as never)
          : failure.detail,
      );
      try {
        await refreshPublicationState();
      } catch {
        // Keep the consumed error if reload fails. Never retry the mutation.
      }
    } finally {
      publishingLock.current = false;
      setPublishing(false);
    }
  }, [
    applyLifecycleDetail,
    detail,
    getIdToken,
    refreshPublicationState,
    t,
  ]);

  const title = detail?.creator_metadata.title?.trim() || t('untitled');
  const practiceLead = contentReviewPracticeLeadName({
    instructor_summary: detail?.instructor_summary,
    creator_metadata: detail?.creator_metadata,
    creator: detail?.creator,
  });
  const uploadedBy = contentReviewUploaderName({ uploaded_by: detail?.uploaded_by });
  const lastReviewer = assignedLastReviewerLabel(
    { editorial: detail?.editorial },
    t('actors.teamFallback'),
  );
  const duration = formatContentReviewDuration(
    detail?.creator_metadata.duration_minutes,
    detail?.creator_metadata.duration_seconds,
  );
  const updated = formatSessionDate(detail?.publication.updated_at ?? undefined, locale);

  const stepContent = useMemo(() => {
    if (!detail) return null;
    const meta = detail.creator_metadata;
    const languageLabel =
      meta.language === 'he' ? t('languageHe') : meta.language === 'en' ? t('languageEn') : meta.language;

    if (step === 'preview') {
      return (
        <div className="studio-cr-step" data-cr-step="preview">
          <h2 className="studio-cr-step__title" tabIndex={-1}>
            {t('steps.preview')}
          </h2>
          <p className="studio-cr-step__lede">{t('previewLede')}</p>
          {meta.description ? (
            <p className="studio-cr-prose">{meta.description}</p>
          ) : (
            <p className="studio-cr-empty-inline">{t('noDescription')}</p>
          )}
          <dl className="studio-cr-meta">
            <MetaRow label={t('leadsPractice')} value={practiceLead || meta.instructor} />
            {uploadedBy ? <MetaRow label={t('uploadedByLabel')} value={uploadedBy} /> : null}
            <MetaRow label={t('fields.duration')} value={duration} />
            <MetaRow label={t('fields.language')} value={languageLabel} />
            <MetaRow label={t('fields.difficulty')} value={humanizeToken(meta.difficulty)} />
            <MetaRow label={t('fields.environment')} value={humanizeToken(meta.environment)} />
            <MetaRow
              label={t('fields.backgroundMusic')}
              value={
                [meta.background_music, meta.background_music_creator]
                  .filter(Boolean)
                  .join(' · ') || null
              }
            />
          </dl>
        </div>
      );
    }

    if (step === 'details' || step === 'safety' || step === 'practice') {
      return null;
    }

    return (
      <ContentReviewSummaryStep
        detail={detail}
        confirmed={confirmed}
        publishing={publishing}
        publishError={publishError}
        publishIssues={publishIssues}
        workspace={workspaceState}
        onConfirmChange={setConfirmed}
        onPublish={() => void handlePublish()}
        onApprove={() => void handleApproveWithoutPublishing()}
        onTakeOffline={() => {
          setLifecycleError(null);
          setOfflineOpen(true);
        }}
        onRestore={() => {
          setPublishError(null);
          setRestoreOpen(true);
        }}
        lifecycleBusy={lifecycleBusy}
        onNavigate={requestStepChange}
        onRefresh={() => {
          setConfirmed(false);
          setPublishError(null);
          setPublishIssues([]);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }, [
    confirmed,
    detail,
    duration,
    handleApproveWithoutPublishing,
    handlePublish,
    lifecycleBusy,
    practiceLead,
    publishError,
    publishIssues,
    publishing,
    requestStepChange,
    step,
    t,
    uploadedBy,
    workspaceState,
  ]);

  if (publishedDetail) {
    return <ContentReviewPublishSuccess detail={publishedDetail} queueHref={backHref} />;
  }

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <p className="studio-session-list__status" role="status">
            {t('loadingSession')}
          </p>
        </div>
      </main>
    );
  }

  if (forbidden || notFound || error || !detail) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <Link href={backHref} className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('backToQueue')}
          </Link>
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">
              {forbidden
                ? t('forbiddenTitle')
                : notFound
                  ? t('notFoundTitle')
                  : t('errorTitle')}
            </p>
            <p className="studio-session-list__empty-text">
              {error ??
                (forbidden ? t('forbiddenBody') : notFound ? t('notFoundBody') : t('errorBody'))}
            </p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
            {forbidden || notFound ? (
              <Link href="/studio" className="studio-form-page__back">
                {t('backToStudio')}
              </Link>
            ) : null}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page">
        <Link
          href={backHref}
          className="studio-form-page__back"
          onClick={(event) => {
            if (!anyDirty) return;
            event.preventDefault();
            requestLeaveWorkspace(backHref);
          }}
        >
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToQueue')}
        </Link>

        <header className="studio-cr-workspace__header">
          <div className="studio-cr-workspace__identity">
            <h1 className="studio-cr-workspace__title">{title}</h1>
            <p className="studio-cr-workspace__subtitle">
              {[
                practiceLead || null,
                uploadedBy ? t('uploadedBy', { name: uploadedBy }) : null,
                duration,
                updated ? t('lastUpdated', { date: updated }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="studio-cr-workspace__header-actions">
            {(() => {
              const presentation = managementStatusPresentation({
                editorialStatus: editorialStatusFromDetail(detail),
                reviewStatus: detail.review_status,
              });
              return (
                <span
                  className={`studio-dd-badge ${
                    presentation.primaryTone === 'resubmitted'
                      ? 'studio-dd-badge--resubmitted'
                      : presentation.primaryTone === 'changes_requested'
                        ? 'studio-dd-badge--returned'
                        : presentation.primaryTone === 'rejected'
                          ? 'studio-dd-badge--rejected'
                          : presentation.primaryTone === 'pending_review' ||
                              presentation.primaryTone === 'in_review'
                            ? 'studio-dd-badge--draft'
                            : presentation.primaryTone === 'live' ||
                                presentation.primaryTone === 'approved'
                              ? 'studio-dd-badge--published'
                              : presentation.primaryTone === 'offline' ||
                                  presentation.primaryTone === 'archived'
                                ? 'studio-dd-badge--archived'
                                : 'studio-dd-badge--empty'
                  }`}
                >
                  {t(presentation.primaryKey as never)}
                </span>
              );
            })()}
            <StudioOverflowMenu
              label={t('lifecycle.moreActions')}
              items={[
                ...(canRejectSession(detail.permissions, detail.editorial)
                  ? [
                      {
                        id: 'reject',
                        label: t('lifecycle.rejectAction'),
                        onSelect: () => {
                          setLifecycleError(null);
                          setRejectConfirmed(false);
                          setRejectOpen(true);
                        },
                      },
                    ]
                  : []),
                ...(reviewerCanTakeOffline(detail.editorial)
                  ? [
                      {
                        id: 'offline',
                        label: t('lifecycle.takeOffline'),
                        onSelect: () => {
                          setLifecycleError(null);
                          setOfflineOpen(true);
                        },
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </header>

        {isPostPublicationReviewStatus(detail.review_status) ? (
          <p className="studio-cr-live-note" role="status">
            {detail.review_status === 'offline' ? t('offlineEditNote') : t('liveEditNote')}
          </p>
        ) : null}

        <section className="studio-cr-lifecycle" aria-label={t('lifecycle.aria')}>
          <dl className="studio-cr-meta">
            <MetaRow
              label={t('fields.editorialStatus')}
              value={
                editorialStatusFromDetail(detail)
                  ? t(editorialStatusLabelKey(editorialStatusFromDetail(detail)) as never)
                  : t(reviewStatusLabelKey(detail.review_status))
              }
            />
            <MetaRow
              label={t('fields.reviewStatus')}
              value={t(reviewStatusLabelKey(detail.review_status))}
            />
            {detail.editorial?.review_round ? (
              <MetaRow
                label={t('fields.reviewRound')}
                value={t('lifecycle.round', { round: detail.editorial.review_round })}
              />
            ) : null}
            <MetaRow
              label={t('fields.latestSubmitted')}
              value={formatSessionDate(detail.editorial?.latest_submitted_at ?? undefined, locale)}
            />
            {lastReviewer ? (
              <MetaRow
                label={t('publication.approvalReviewer')}
                value={t('lifecycle.lastReviewedBy', { name: lastReviewer })}
              />
            ) : null}
          </dl>
          {detail.editorial?.creator_feedback?.message ? (
            <div className="studio-cr-lifecycle__feedback">
              <p className="studio-cr-block__title">{t('lifecycle.previousFeedback')}</p>
              <p className="studio-cr-prose">{detail.editorial.creator_feedback.message}</p>
            </div>
          ) : null}
          {creatorResponse ? (
            <div className="studio-cr-lifecycle__feedback">
              <p className="studio-cr-block__title">{t('lifecycle.creatorResponse')}</p>
              <p className="studio-cr-prose">{creatorResponse}</p>
            </div>
          ) : null}
          <div className="studio-cr-lifecycle__actions">
            {canStartReview(detail.permissions, detail.editorial) &&
            !hasApprovalLifecycleContract(detail.editorial) ? (
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                disabled={lifecycleBusy}
                onClick={() => void runLifecycleAction('start')}
              >
                {lifecycleBusy ? t('lifecycle.starting') : t('lifecycle.startReview')}
              </button>
            ) : null}
            {canRequestChanges(detail.permissions, detail.editorial) ? (
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                disabled={lifecycleBusy}
                onClick={() => {
                  setLifecycleError(null);
                  setRequestOpen(true);
                }}
              >
                {t('lifecycle.requestChanges')}
              </button>
            ) : null}
          </div>
          {lifecycleMessage ? (
            <p className="studio-cr-summary__ready" role="status">
              {lifecycleMessage}
            </p>
          ) : null}
          {lifecycleError ? (
            <p className="studio-form__error" role="alert">
              {lifecycleError}
            </p>
          ) : null}
        </section>

        <nav className="studio-cr-steps" aria-label={t('stepsAria')}>
          {CONTENT_REVIEW_STEPS.map((id) => (
            <button
              key={id}
              type="button"
              className={`studio-cr-steps__btn${step === id ? ' studio-cr-steps__btn--active' : ''}`}
              aria-current={step === id ? 'step' : undefined}
              onClick={() => requestStepChange(id)}
            >
              {t(CONTENT_REVIEW_STEP_LABEL_KEYS[id])}
            </button>
          ))}
        </nav>

        {mediaReplacementNotice ? <p className="studio-form__success" role="status">{mediaReplacementNotice}</p> : null}
        <ContentReviewMediaReplacementPanel detail={detail} onUpdated={applyLifecycleDetail} onReviewRefreshed={applyMediaReplacementRefresh} onNotice={setMediaReplacementNotice} />

        <div className="studio-cr-workspace__layout">
          {/* Media stays mounted across steps so playback is not reset. */}
          <ContentReviewMediaPreview media={detail.media} title={title} />
          <div className="studio-cr-workspace__content">
            {/* Keep editors mounted so unsaved work survives step changes. */}
            <div hidden={step !== 'details'} data-cr-step="details">
              <ContentReviewMetadataStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                editorialStatus={editorialStatusFromDetail(detail)}
                editorial={detail.editorial}
                concurrencyToken={concurrencyToken}
                onConcurrencyToken={setConcurrencyToken}
                onSaved={applyMetadataSaved}
                registerDirty={setDirtyDetails}
                registerBusy={setSavingDetails}
                registerConflict={setConflictDetails}
              />
            </div>
            <div hidden={step !== 'safety'} data-cr-step="safety">
              <ContentReviewSafetyStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                editorialStatus={editorialStatusFromDetail(detail)}
                editorial={detail.editorial}
                initialAssignments={detail.safety.assignments}
                initialSafetyState={detail.safety.safety_review_state}
                initialReviewedAt={detail.safety.safety_reviewed_at}
                initialCatalogRevision={detail.safety.catalog_revision ?? null}
                permissions={detail.permissions}
                registerDirty={setDirtySafety}
                registerBusy={setSavingSafety}
                registerConflict={setConflictSafety}
                onSafetyUpdated={applySafetyUpdated}
              />
            </div>
            <div hidden={step !== 'practice'} data-cr-step="practice">
              <ContentReviewPracticeFlowStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                editorialStatus={editorialStatusFromDetail(detail)}
                editorial={detail.editorial}
                flowReconfirmationRequired={
                  detail.editorial?.flow_reconfirmation_required === true
                }
                concurrencyToken={concurrencyToken}
                onConcurrencyToken={setConcurrencyToken}
                onSaved={applyPracticeFlowSaved}
                registerDirty={setDirtyPractice}
                registerBusy={setSavingPractice}
                registerConflict={setConflictPractice}
              />
            </div>
            {step !== 'details' && step !== 'safety' && step !== 'practice' ? stepContent : null}
            {step !== 'summary' ? (
              <div className="studio-cr-workspace__readiness-aside">
                <ContentReviewReadinessPanel
                  readiness={detail.readiness}
                  onNavigate={requestStepChange}
                  compact
                />
              </div>
            ) : null}
            <ContentReviewNotesPanel
              sessionId={detail.id}
              canAdd={canAddEditorialNote(detail.permissions, detail.editorial)}
              draft={noteDraft}
              onDraftChange={setNoteDraft}
              onNotesChanged={() => setHistoryReloadKey((value) => value + 1)}
            />
            <ContentReviewHistoryPanel sessionId={detail.id} reloadKey={historyReloadKey} />
          </div>
        </div>
      </div>

      <StudioConfirmDialog
        open={leaveOpen}
        title={t('workspace.leaveDirtyTitle')}
        message={t('workspace.leaveDirtyBody')}
        cancelLabel={t('workspace.stay')}
        confirmLabel={t('workspace.leaveAnyway')}
        onCancel={() => {
          setLeaveOpen(false);
          setPendingStep(null);
          setPendingHref(null);
          setPendingLifecycle(null);
        }}
        onConfirm={() => {
          if (pendingStep) setStep(pendingStep);
          const href = pendingHref;
          const lifecycle = pendingLifecycle;
          setLeaveOpen(false);
          setPendingStep(null);
          setPendingHref(null);
          setPendingLifecycle(null);
          if (href) router.push(href);
          else if (lifecycle === 'request') setRequestOpen(true);
          else if (lifecycle === 'reject') setRejectOpen(true);
        }}
      />

      <ContentReviewLifecycleDialog
        open={requestOpen}
        title={t('lifecycle.requestTitle')}
        supportingText={t('lifecycle.requestBody')}
        visibilityNote={t('lifecycle.creatorVisible')}
        fieldLabel={t('lifecycle.requestField')}
        placeholder={t('lifecycle.requestPlaceholder')}
        value={requestFeedback}
        onChange={setRequestFeedback}
        cancelLabel={t('lifecycle.cancel')}
        confirmLabel={t('lifecycle.requestChanges')}
        confirmBusy={lifecycleBusy}
        confirmBusyLabel={t('lifecycle.saving')}
        error={requestOpen ? lifecycleError : null}
        onCancel={() => {
          if (lifecycleBusy) return;
          setRequestOpen(false);
        }}
        onConfirm={() => void runLifecycleAction('request')}
      />

      <ContentReviewLifecycleDialog
        open={rejectOpen}
        title={t('lifecycle.rejectTitle')}
        supportingText={t('lifecycle.rejectBody')}
        visibilityNote={t('lifecycle.creatorVisible')}
        fieldLabel={t('lifecycle.rejectField')}
        placeholder={t('lifecycle.rejectPlaceholder')}
        value={rejectFeedback}
        onChange={setRejectFeedback}
        cancelLabel={t('lifecycle.cancel')}
        confirmLabel={t('lifecycle.rejectConfirm')}
        confirmBusy={lifecycleBusy}
        confirmBusyLabel={t('lifecycle.saving')}
        error={rejectOpen ? lifecycleError : null}
        confirmationLabel={t('lifecycle.rejectCheckbox')}
        confirmed={rejectConfirmed}
        onConfirmedChange={setRejectConfirmed}
        onCancel={() => {
          if (lifecycleBusy) return;
          setRejectOpen(false);
          setRejectConfirmed(false);
        }}
        onConfirm={() => void runLifecycleAction('reject')}
      />

      <StudioConfirmDialog
        open={offlineOpen}
        title={t('lifecycle.offlineTitle')}
        message={t('lifecycle.offlineBody')}
        cancelLabel={t('lifecycle.cancel')}
        confirmLabel={lifecycleBusy ? t('lifecycle.saving') : t('lifecycle.takeOffline')}
        confirmBusy={lifecycleBusy}
        confirmBusyLabel={t('lifecycle.saving')}
        onCancel={() => {
          if (lifecycleBusy) return;
          setOfflineOpen(false);
        }}
        onConfirm={() => void handleTakeOffline()}
      />

      <StudioConfirmDialog
        open={restoreOpen}
        title={t('restore.confirmTitle')}
        message={publishError ? `${t('restore.confirmBody')} ${publishError}` : t('restore.confirmBody')}
        cancelLabel={t('lifecycle.cancel')}
        confirmLabel={publishing ? t('restore.restoring') : t('restore.cta')}
        confirmBusy={publishing}
        confirmBusyLabel={t('restore.restoring')}
        onCancel={() => {
          if (publishing) return;
          setRestoreOpen(false);
        }}
        onConfirm={() => void handleRestore()}
      />
    </main>
  );
}
