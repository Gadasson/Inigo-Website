'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import SafetyGuidanceSections from '@/components/studio/content-review/SafetyGuidanceSections';
import SafetyProfilePicker from '@/components/studio/content-review/SafetyProfilePicker';
import SafetyProfileEditorDialog from '@/components/studio/content-review/SafetyProfileEditorDialog';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
  overlayEditorialPermittedActions,
  parseContentReviewApiFailure,
  type ContentReviewPermissions,
  type ContentReviewReadinessReport,
  type ContentReviewSafetyAssignment,
  type ContentReviewStatus,
} from '@/lib/api/studioContentReview';
import {
  confirmSessionSafety,
  fetchSessionSafety,
  fetchSafetyProfile,
  putSessionSafetyAssignments,
  type SafetyProfileDetail,
  type SafetyProfileSummary,
  type SessionSafetyResponse,
} from '@/lib/api/studioContentReviewSafety';
import {
  assignmentTitle,
  canViewSafetyDrafts,
  isSafetyAssignmentSelectionDirty,
  mergeAttachedProfileIds,
  reorderProfileIds,
} from '@/lib/studio/safetyProfileEditor';
import {
  assignmentHasHumanReadableTitle,
  assignmentsNeedAuthoritativeRefresh,
  mergeAssignmentTitles,
  safetyAssignmentApproval,
  safetyStepUxState,
  selectedAssignmentsApproval,
} from '@/lib/studio/contentReviewSafetyUx';
import {
  canApproveSafetyProfiles,
  canEditSafetyDrafts,
} from '@/lib/studio/contentReviewEditor';
import {
  isSafetyStepDirty,
  sessionConcurrencyTokenFromSafety,
} from '@/lib/studio/contentReviewWorkspace';
import { formatSessionDate as formatDate } from '@/lib/studio/formatSessionDate';
import {
  isConcurrencyConflict,
  isPostPublicationReviewStatus,
  isSafetyReconfirmationRequired,
  reviewerCanAssignSafety,
  reviewerCanConfirmSafety,
  type ContentReviewEditorialSummary,
} from '@/lib/studio/contentReviewLifecycle';

type Props = {
  sessionId: number | string;
  reviewStatus: ContentReviewStatus;
  editorialStatus?: string | null;
  editorial?: ContentReviewEditorialSummary | null;
  initialAssignments: ContentReviewSafetyAssignment[];
  initialSafetyState: string | null;
  initialReviewedAt: string | null;
  initialCatalogRevision: number | null;
  permissions: ContentReviewPermissions;
  registerDirty?: (dirty: boolean) => void;
  registerBusy?: (busy: boolean) => void;
  registerConflict?: (conflict: boolean) => void;
  onSafetyUpdated: (payload: {
    assignments: ContentReviewSafetyAssignment[];
    safety_review_state: string | null;
    safety_reviewed_at: string | null;
    catalog_revision: number | null;
    readiness: ContentReviewReadinessReport;
    /** Session template concurrency token when the API provides it. */
    session_updated_at?: string | null;
  }) => void;
};

type EditorMode = 'create' | 'edit-draft' | 'clone' | 'new-version';

export default function ContentReviewSafetyStep({
  sessionId,
  reviewStatus,
  editorialStatus,
  editorial = null,
  initialAssignments,
  initialSafetyState,
  initialReviewedAt,
  initialCatalogRevision,
  permissions,
  registerDirty,
  registerBusy,
  registerConflict,
  onSafetyUpdated,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { getIdToken } = useAuth();
  const [assignments, setAssignments] = useState(initialAssignments);
  const [selectedIds, setSelectedIds] = useState(() =>
    initialAssignments.map((item) => item.profile_id),
  );
  const [baselineIds, setBaselineIds] = useState(() =>
    initialAssignments.map((item) => item.profile_id),
  );
  const [safetyState, setSafetyState] = useState(initialSafetyState);
  const [reviewedAt, setReviewedAt] = useState(initialReviewedAt);
  const [catalogRevision, setCatalogRevision] = useState(initialCatalogRevision);
  const [previewById, setPreviewById] = useState<Record<number, SafetyProfileDetail>>({});
  const [guidanceOpenIds, setGuidanceOpenIds] = useState<number[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>('create');
  const [editorProfileId, setEditorProfileId] = useState<number | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(() =>
    assignmentsNeedAuthoritativeRefresh(initialAssignments, locale),
  );
  const [resolveFailed, setResolveFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [gatedEditorial, setGatedEditorial] = useState(editorial);

  useEffect(() => {
    setGatedEditorial(editorial);
  }, [editorial]);

  const postPublication = isPostPublicationReviewStatus(reviewStatus);
  const canAssign = reviewerCanAssignSafety({
    permissions,
    editorial: gatedEditorial,
    reviewStatus,
    editorialStatus,
  });
  const canConfirm = reviewerCanConfirmSafety({
    permissions,
    editorial: gatedEditorial,
    reviewStatus,
    editorialStatus,
  });
  const canEditDrafts = canEditSafetyDrafts(permissions);
  const canApprove = canApproveSafetyProfiles(permissions);
  const canPreviewDrafts = canViewSafetyDrafts(permissions);
  const pendingOnly = canAssign || canConfirm;
  const dirty = isSafetyAssignmentSelectionDirty(selectedIds, baselineIds);
  const stepDirty = isSafetyStepDirty({
    assignmentDirty: dirty,
    editorDirty,
    editorOpen,
  });
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    registerDirty?.(stepDirty);
  }, [stepDirty, registerDirty]);

  useEffect(() => {
    registerBusy?.(busy || resolving);
  }, [busy, resolving, registerBusy]);

  useEffect(() => {
    registerConflict?.(conflict);
  }, [conflict, registerConflict]);

  useEffect(() => {
    setSafetyState(initialSafetyState);
    setReviewedAt(initialReviewedAt);
    setCatalogRevision(initialCatalogRevision);
    setAssignments(initialAssignments);
    // Preserve unsaved local assignment edits across parent readiness refreshes.
    if (!dirtyRef.current) {
      const ids = initialAssignments.map((item) => item.profile_id);
      setSelectedIds(ids);
      setBaselineIds(ids);
    }
  }, [
    initialAssignments,
    initialSafetyState,
    initialReviewedAt,
    initialCatalogRevision,
  ]);

  const selectedAssignments = useMemo(() => {
    return selectedIds.map((id, index) => {
      const existing = assignments.find((item) => item.profile_id === id);
      return (
        existing ?? {
          profile_id: id,
          profile_code: null,
          sort_order: index,
          has_public_approved_version: null,
          approved_title_en: null,
          approved_title_he: null,
        }
      );
    });
  }, [selectedIds, assignments]);

  const approval = selectedAssignmentsApproval(selectedAssignments);
  const uxState = safetyStepUxState({
    pendingOnly,
    resolving,
    resolveFailed,
    selectedCount: selectedIds.length,
    dirty,
    safetyState,
    approval,
  });

  const fillMissingTitles = useCallback(
    async (nextAssignments: ContentReviewSafetyAssignment[], token: string) => {
      const missing = nextAssignments.filter(
        (assignment) => !assignmentHasHumanReadableTitle(assignment, locale),
      );
      if (missing.length === 0) return nextAssignments;
      const details = await Promise.all(
        missing.map((assignment) =>
          fetchSafetyProfile(assignment.profile_id, token).catch(() => null),
        ),
      );
      const titlesById = new Map<number, { title_en: string | null; title_he: string | null }>();
      for (const detail of details) {
        if (!detail) continue;
        titlesById.set(detail.id, {
          title_en:
            detail.current_approved_content?.title_en ??
            detail.current_approved_version?.title_en ??
            null,
          title_he:
            detail.current_approved_content?.title_he ??
            detail.current_approved_version?.title_he ??
            null,
        });
      }
      return nextAssignments.map((assignment) =>
        mergeAssignmentTitles(assignment, titlesById.get(assignment.profile_id)),
      );
    },
    [locale],
  );

  const applyServerSafety = useCallback(
    (payload: SessionSafetyResponse, options?: { preserveLocalSelection?: boolean }) => {
      const serverIds = payload.assignments.map((item) => item.profile_id);
      setGatedEditorial((current) =>
        overlayEditorialPermittedActions(current ?? editorial, payload.permitted_actions),
      );
      setAssignments(payload.assignments);
      setSafetyState(payload.safety_review_state);
      setReviewedAt(payload.safety_reviewed_at);
      setCatalogRevision(payload.catalog_revision);
      setResolveFailed(false);

      if (options?.preserveLocalSelection && dirtyRef.current) {
        const merged = mergeAttachedProfileIds(selectedIds, baselineIds, serverIds);
        setSelectedIds(merged.selectedIds);
        setBaselineIds(merged.baselineIds);
      } else {
        setSelectedIds(serverIds);
        setBaselineIds(serverIds);
      }

      onSafetyUpdated({
        assignments: payload.assignments,
        safety_review_state: payload.safety_review_state,
        safety_reviewed_at: payload.safety_reviewed_at,
        catalog_revision: payload.catalog_revision,
        readiness: payload.readiness,
        session_updated_at: sessionConcurrencyTokenFromSafety(payload),
      });
    },
    [baselineIds, editorial, onSafetyUpdated, selectedIds],
  );

  const mergeApproveAndAttach = useCallback(
    (payload: SessionSafetyResponse) => {
      applyServerSafety(payload, { preserveLocalSelection: true });
      setEditorOpen(false);
    },
    [applyServerSafety],
  );

  const hydrateFromAuthoritativeSafety = useCallback(async () => {
    const needsResolution = assignmentsNeedAuthoritativeRefresh(
      dirtyRef.current ? assignments : initialAssignments,
      locale,
    );
    if (needsResolution) setResolving(true);
    setResolveFailed(false);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const payload = await fetchSessionSafety(sessionId, token);
      const hydratedAssignments = await fillMissingTitles(payload.assignments, token);
      applyServerSafety(
        { ...payload, assignments: hydratedAssignments },
        { preserveLocalSelection: dirtyRef.current },
      );
    } catch (err) {
      if (needsResolution) {
        setResolveFailed(true);
        setError(parseContentReviewApiFailure(err).detail);
      }
    } finally {
      setResolving(false);
    }
  }, [
    applyServerSafety,
    assignments,
    fillMissingTitles,
    getIdToken,
    initialAssignments,
    locale,
    sessionId,
  ]);

  useEffect(() => {
    void hydrateFromAuthoritativeSafety();
    // Resolve incomplete session-detail safety payloads once per session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function reloadSafety() {
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const payload = await fetchSessionSafety(sessionId, token);
      const hydratedAssignments = await fillMissingTitles(payload.assignments, token);
      applyServerSafety({ ...payload, assignments: hydratedAssignments });
    } catch (err) {
      setResolveFailed(true);
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  }

  async function saveAssignments() {
    if (!canAssign || !pendingOnly || postPublication) return;
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const payload = await putSessionSafetyAssignments(
        sessionId,
        {
          profile_ids: selectedIds,
          expected_catalog_revision: catalogRevision,
        },
        token,
      );
      const hydratedAssignments = await fillMissingTitles(payload.assignments, token);
      applyServerSafety({ ...payload, assignments: hydratedAssignments });
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (isSafetyReconfirmationRequired(failure)) {
        setConflict(false);
        setError(t('safety.liveConfirmRequired'));
        return;
      }
      if (isConcurrencyConflict(failure)) setConflict(true);
      setError(failure.detail);
    } finally {
      setBusy(false);
    }
  }

  async function confirmSafety() {
    if (!canConfirm || !pendingOnly) return;
    if (!postPublication && dirty) return;
    if (approval !== 'approved') return;
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const payload = await confirmSessionSafety(
        sessionId,
        {
          expected_catalog_revision: catalogRevision,
          ...(postPublication ? { profile_ids: selectedIds } : {}),
        },
        token,
      );
      const hydratedAssignments = await fillMissingTitles(payload.assignments, token);
      applyServerSafety({ ...payload, assignments: hydratedAssignments });
      setConfirmOpen(false);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (isSafetyReconfirmationRequired(failure)) {
        setConflict(false);
        setConfirmOpen(true);
        setError(t('safety.liveConfirmRequired'));
        return;
      }
      if (isConcurrencyConflict(failure)) setConflict(true);
      setError(failure.detail);
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(profile: SafetyProfileSummary) {
    try {
      const token = await getIdToken();
      const detail = await fetchSafetyProfile(profile.id, token);
      setPreviewById((current) => ({ ...current, [profile.id]: detail }));
      setEditorMode(detail.open_draft_content ? 'edit-draft' : 'edit-draft');
      setEditorProfileId(profile.id);
      setEditorOpen(true);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    }
  }

  async function toggleGuidance(profileId: number) {
    if (guidanceOpenIds.includes(profileId)) {
      setGuidanceOpenIds((ids) => ids.filter((id) => id !== profileId));
      return;
    }
    if (!previewById[profileId]) {
      try {
        const token = await getIdToken();
        const detail = await fetchSafetyProfile(profileId, token);
        setPreviewById((current) => ({ ...current, [profileId]: detail }));
        setAssignments((current) =>
          current.map((assignment) =>
            assignment.profile_id === profileId
              ? mergeAssignmentTitles(assignment, {
                  title_en:
                    detail.current_approved_content?.title_en ??
                    detail.current_approved_version?.title_en ??
                    null,
                  title_he:
                    detail.current_approved_content?.title_he ??
                    detail.current_approved_version?.title_he ??
                    null,
                })
              : assignment,
          ),
        );
      } catch (err) {
        setError(parseContentReviewApiFailure(err).detail);
        return;
      }
    }
    setGuidanceOpenIds((ids) => (ids.includes(profileId) ? ids : [...ids, profileId]));
  }

  function openCreate() {
    setEditorMode('create');
    setEditorProfileId(null);
    setEditorOpen(true);
  }

  function openClone(profile: SafetyProfileSummary) {
    setEditorMode('clone');
    setEditorProfileId(profile.id);
    setEditorOpen(true);
  }

  const reviewedDate = formatDate(reviewedAt ?? undefined, locale);
  const showSave = canAssign && pendingOnly && dirty && !postPublication;
  const showConfirm =
    canConfirm &&
    pendingOnly &&
    approval === 'approved' &&
    (postPublication
      ? dirty || uxState === 'awaiting_confirmation'
      : uxState === 'awaiting_confirmation');
  const showChoose = canAssign && pendingOnly && uxState === 'no_assignment';
  const showAdd = canAssign && pendingOnly && selectedIds.length > 0;
  const showDiscard = dirty;
  const showRecovery = uxState === 'unknown_approval' || resolveFailed;

  return (
    <div className="studio-cr-step">
      <h2 className="studio-cr-step__title">{t('steps.safety')}</h2>
      <p className="studio-cr-step__lede">{t('safetyLedeInteractive')}</p>

      {uxState === 'complete' ? (
        <div className="studio-cr-safety-success" role="status">
          <p className="studio-cr-safety-success__title">{t('safety.reviewComplete')}</p>
          {reviewedDate ? (
            <p className="studio-cr-safety-success__date">
              {t('safety.confirmedOn', { date: reviewedDate })}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="studio-cr-next-action" role="status">
          {uxState === 'lifecycle_blocked'
            ? t('safety.nextOfflineBlocked')
            : uxState === 'loading'
              ? t('safety.resolvingApproval')
              : uxState === 'unknown_approval'
                ? t('safety.unknownApproval')
                : uxState === 'no_assignment'
                  ? t('safety.chooseGuidance')
                  : uxState === 'unsaved_changes'
                    ? postPublication
                      ? t('safety.liveUnsaved')
                      : t('safety.saveChanges')
                    : uxState === 'invalid_assignment'
                      ? t('safety.invalidAssignment')
                      : t('safety.confirmReview')}
        </p>
      )}

      {!pendingOnly ? (
        <p className="studio-form__error" role="alert">
          {postPublication ? t('safety.liveReadOnly') : t('safety.lifecycleBlocked')}
        </p>
      ) : null}
      {postPublication && pendingOnly ? (
        <p className="studio-cr-phase-note">{t('safety.liveConfirmRequired')}</p>
      ) : null}

      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {conflict ? (
        <div className="studio-cr-conflict" role="alert">
          <p>{t('safety.conflictBody')}</p>
          <button type="button" className="studio-form__submit" disabled={busy} onClick={() => void reloadSafety()}>
            {t('safety.reloadServer')}
          </button>
        </div>
      ) : null}

      {showRecovery && !conflict ? (
        <div className="studio-cr-conflict" role="status">
          <p>{t('safety.unknownApprovalBody')}</p>
          <button
            type="button"
            className="studio-form__submit"
            disabled={busy || resolving}
            onClick={() => void reloadSafety()}
          >
            {t('safety.reloadServer')}
          </button>
        </div>
      ) : null}

      <div className="studio-cr-block">
        <div className="studio-cr-block__head">
          <h3 className="studio-cr-block__title">{t('fields.safetyProfiles')}</h3>
          {showChoose || showAdd ? (
            <button
              type="button"
              className="studio-confirm-dialog__btn--secondary"
              onClick={() => setPickerOpen(true)}
            >
              {selectedIds.length === 0 ? t('safety.chooseGuidance') : t('safety.addGuidance')}
            </button>
          ) : null}
        </div>

        {selectedAssignments.length === 0 ? (
          <p className="studio-cr-empty-inline">{t('noSafetyProfiles')}</p>
        ) : (
          <ol className="studio-cr-assignment-list">
            {selectedAssignments.map((assignment, index) => {
              const preview = previewById[assignment.profile_id];
              const approved = preview?.current_approved_content;
              const title =
                assignmentTitle(assignment, locale) || t('unnamedProfile');
              const approvalState = safetyAssignmentApproval(
                assignment.has_public_approved_version,
              );
              const guidanceOpen = guidanceOpenIds.includes(assignment.profile_id);
              return (
                <li key={assignment.profile_id} className="studio-cr-assignment">
                  <div className="studio-cr-assignment__head">
                    <div className="studio-cr-assignment__copy">
                      <p className="studio-cr-assignment__name">{title}</p>
                      <p className="studio-cr-assignment__status">
                        {approvalState === 'approved'
                          ? t('safety.assignmentApproved')
                          : approvalState === 'unapproved'
                            ? t('safety.assignmentUnapproved')
                            : t('safety.assignmentUnknown')}
                      </p>
                    </div>
                    <div className="studio-cr-assignment__actions">
                      {selectedIds.length > 1 && canAssign && pendingOnly ? (
                        <>
                          <button
                            type="button"
                            className="studio-cr-assignment__reorder"
                            disabled={index === 0}
                            aria-label={t('safety.moveUp')}
                            onClick={() =>
                              setSelectedIds((ids) => reorderProfileIds(ids, index, index - 1))
                            }
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="studio-cr-assignment__reorder"
                            disabled={index === selectedIds.length - 1}
                            aria-label={t('safety.moveDown')}
                            onClick={() =>
                              setSelectedIds((ids) => reorderProfileIds(ids, index, index + 1))
                            }
                          >
                            ↓
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="studio-confirm-dialog__btn--secondary"
                        onClick={() => void toggleGuidance(assignment.profile_id)}
                      >
                        {guidanceOpen ? t('safety.hideGuidance') : t('safety.viewGuidance')}
                      </button>
                      {canAssign && pendingOnly ? (
                        <button
                          type="button"
                          className="studio-confirm-dialog__btn--secondary"
                          onClick={() =>
                            setSelectedIds((ids) => ids.filter((id) => id !== assignment.profile_id))
                          }
                        >
                          {t('safety.remove')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {approvalState === 'unapproved' ? (
                    <p className="studio-form__error">{t('safety.unapprovedCannotAssign')}</p>
                  ) : null}
                  {guidanceOpen && approved ? (
                    <SafetyGuidanceSections
                      content={approved}
                      lang={locale}
                      headingIdPrefix={`cr-safety-${assignment.profile_id}`}
                    />
                  ) : null}
                  {guidanceOpen && preview && !approved ? (
                    <p className="studio-cr-assignment__status">{t('safety.noApproved')}</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {showSave || showConfirm || showDiscard ? (
        <div className="studio-cr-dialog__actions">
          {showSave ? (
            <button
              type="button"
              className="studio-form__submit"
              disabled={busy || resolving}
              onClick={() => void saveAssignments()}
            >
              {busy ? t('safety.savingAssignments') : t('safety.saveChanges')}
            </button>
          ) : null}
          {showConfirm ? (
            <button
              type="button"
              className="studio-form__submit"
              disabled={busy || resolving}
              onClick={() => setConfirmOpen(true)}
            >
              {t('safety.confirmReview')}
            </button>
          ) : null}
          {showDiscard ? (
            <button
              type="button"
              className="studio-confirm-dialog__btn--secondary"
              onClick={() => setDiscardOpen(true)}
            >
              {t('safety.discardLocal')}
            </button>
          ) : null}
        </div>
      ) : null}

      {uxState === 'unsaved_changes' || uxState === 'awaiting_confirmation' ? (
        <p className="studio-cr-phase-note">{t('safety.saveVsConfirmNote')}</p>
      ) : null}

      <SafetyProfilePicker
        open={pickerOpen}
        assignedIds={selectedIds}
        canEditDrafts={canEditDrafts}
        canPreviewDrafts={canPreviewDrafts}
        onClose={() => setPickerOpen(false)}
        onSelect={(profile) => {
          if (!profile.has_approved_version) return;
          setSelectedIds((ids) => (ids.includes(profile.id) ? ids : [...ids, profile.id]));
          setAssignments((current) => {
            if (current.some((item) => item.profile_id === profile.id)) return current;
            return [
              ...current,
              {
                profile_id: profile.id,
                profile_code: profile.code,
                sort_order: current.length,
                has_public_approved_version: profile.has_approved_version === true ? true : null,
                approved_title_en: profile.current_approved_version?.title_en ?? null,
                approved_title_he: profile.current_approved_version?.title_he ?? null,
              },
            ];
          });
          setPickerOpen(false);
        }}
        onPreview={(profile) => void openPreview(profile)}
        onClone={(profile) => {
          setPickerOpen(false);
          openClone(profile);
        }}
        onCreateNew={() => {
          setPickerOpen(false);
          openCreate();
        }}
      />

      <SafetyProfileEditorDialog
        open={editorOpen}
        mode={editorMode}
        profileId={editorProfileId}
        sessionId={sessionId}
        canApprove={canApprove}
        canAttachToSession={canAssign && pendingOnly && !postPublication}
        registerDirty={setEditorDirty}
        onClose={() => setEditorOpen(false)}
        onSaved={(detail) => {
          setPreviewById((current) => ({ ...current, [detail.id]: detail }));
          if (detail.has_approved_version) {
            setSelectedIds((ids) => (ids.includes(detail.id) ? ids : [...ids, detail.id]));
            setAssignments((current) => {
              if (current.some((item) => item.profile_id === detail.id)) return current;
              return [
                ...current,
                {
                  profile_id: detail.id,
                  profile_code: detail.code,
                  sort_order: current.length,
                  has_public_approved_version: detail.has_approved_version === true ? true : null,
                  approved_title_en: detail.current_approved_content?.title_en ?? null,
                  approved_title_he: detail.current_approved_content?.title_he ?? null,
                },
              ];
            });
          }
        }}
        onAttached={(payload) => {
          mergeApproveAndAttach(payload);
        }}
      />

      <StudioConfirmDialog
        open={confirmOpen}
        title={postPublication ? t('safety.liveConfirmTitle') : t('safety.confirmTitle')}
        message={postPublication ? t('safety.liveConfirmBody') : t('safety.confirmBody')}
        cancelLabel={t('safety.close')}
        confirmLabel={t('safety.confirmReview')}
        confirmBusy={busy}
        confirmBusyLabel={t('safety.confirming')}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSafety()}
      />

      <StudioConfirmDialog
        open={discardOpen}
        title={t('safety.discardLocalTitle')}
        message={t('safety.discardLocalBody')}
        cancelLabel={t('safety.keepEditing')}
        confirmLabel={t('safety.discardConfirm')}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          setSelectedIds(baselineIds);
          setDiscardOpen(false);
        }}
      />
    </div>
  );
}
