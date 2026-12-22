'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import SafetyGuidanceSections from '@/components/studio/content-review/SafetyGuidanceSections';
import SafetyProfilePicker from '@/components/studio/content-review/SafetyProfilePicker';
import SafetyProfileEditorDialog from '@/components/studio/content-review/SafetyProfileEditorDialog';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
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
  canAssignSafetyProfiles,
  canViewSafetyDrafts,
  isSafetyAssignmentSelectionDirty,
  mergeAttachedProfileIds,
  reorderProfileIds,
} from '@/lib/studio/safetyProfileEditor';
import {
  canApproveSafetyProfiles,
  canConfirmSafetyReview,
  canEditSafetyDrafts,
  safetyStateLabelKey,
} from '@/lib/studio/contentReviewEditor';
import {
  isSafetyStepDirty,
  sessionConcurrencyTokenFromSafety,
} from '@/lib/studio/contentReviewWorkspace';
import { formatSessionDate as formatDate } from '@/lib/studio/formatSessionDate';
import { metadataEditableForLifecycle } from '@/lib/studio/contentReviewMetadataEditor';

type Props = {
  sessionId: number | string;
  reviewStatus: ContentReviewStatus;
  editorialStatus?: string | null;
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
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>('create');
  const [editorProfileId, setEditorProfileId] = useState<number | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const canAssign = canAssignSafetyProfiles(permissions);
  const canConfirm = canConfirmSafetyReview(permissions);
  const canEditDrafts = canEditSafetyDrafts(permissions);
  const canApprove = canApproveSafetyProfiles(permissions);
  const canPreviewDrafts = canViewSafetyDrafts(permissions);
  const pendingOnly = metadataEditableForLifecycle(reviewStatus, editorialStatus);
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
    registerBusy?.(busy);
  }, [busy, registerBusy]);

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
          has_public_approved_version: true,
          approved_title_en: null,
          approved_title_he: null,
        }
      );
    });
  }, [selectedIds, assignments]);

  const nextAction = useMemo(() => {
    if (!pendingOnly) return t('safety.nextOfflineBlocked');
    if (selectedIds.length === 0) return t('safety.nextSelectProfiles');
    if (dirty) return t('safety.nextSaveAssignments');
    if (safetyState !== 'reviewed' && safetyState !== 'confirmed') {
      return t('safety.nextConfirm');
    }
    return t('safety.nextComplete');
  }, [pendingOnly, selectedIds.length, dirty, safetyState, t]);

  const applyServerSafety = useCallback(
    (payload: SessionSafetyResponse, options?: { preserveLocalSelection?: boolean }) => {
      const serverIds = payload.assignments.map((item) => item.profile_id);
      setAssignments(payload.assignments);
      setSafetyState(payload.safety_review_state);
      setReviewedAt(payload.safety_reviewed_at);
      setCatalogRevision(payload.catalog_revision);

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
    [baselineIds, onSafetyUpdated, selectedIds],
  );

  const mergeApproveAndAttach = useCallback(
    (payload: SessionSafetyResponse) => {
      applyServerSafety(payload, { preserveLocalSelection: true });
      setEditorOpen(false);
    },
    [applyServerSafety],
  );

  async function reloadSafety() {
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await fetchSessionSafety(sessionId, token);
      applyServerSafety(payload);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  }

  async function saveAssignments() {
    if (!canAssign || !pendingOnly) return;
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await putSessionSafetyAssignments(
        sessionId,
        {
          profile_ids: selectedIds,
          expected_catalog_revision: catalogRevision,
        },
        token,
      );
      applyServerSafety(payload);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409) setConflict(true);
      setError(failure.detail);
    } finally {
      setBusy(false);
    }
  }

  async function confirmSafety() {
    if (!canConfirm || !pendingOnly) return;
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await confirmSessionSafety(
        sessionId,
        dirty
          ? { profile_ids: selectedIds, expected_catalog_revision: catalogRevision }
          : { expected_catalog_revision: catalogRevision },
        token,
      );
      applyServerSafety(payload);
      setConfirmOpen(false);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409) setConflict(true);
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

  return (
    <div className="studio-cr-step">
      <h2 className="studio-cr-step__title">{t('steps.safety')}</h2>
      <p className="studio-cr-step__lede">{t('safetyLedeInteractive')}</p>

      <dl className="studio-cr-meta">
        <div className="studio-cr-meta__row">
          <dt>{t('fields.safetyState')}</dt>
          <dd>{t(safetyStateLabelKey(safetyState))}</dd>
        </div>
        <div className="studio-cr-meta__row">
          <dt>{t('fields.safetyReviewedAt')}</dt>
          <dd>{formatDate(reviewedAt ?? undefined, locale) || t('noneListed')}</dd>
        </div>
        <div className="studio-cr-meta__row">
          <dt>{t('fields.activeAssignments')}</dt>
          <dd>{selectedIds.length}</dd>
        </div>
      </dl>

      <p className="studio-cr-next-action" role="status">
        {nextAction}
      </p>

      {!pendingOnly ? (
        <p className="studio-form__error" role="alert">
          {t('safety.lifecycleBlocked')}
        </p>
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

      <div className="studio-cr-block">
        <div className="studio-cr-block__head">
          <h3 className="studio-cr-block__title">{t('fields.safetyProfiles')}</h3>
          {canAssign && pendingOnly ? (
            <button
              type="button"
              className="studio-confirm-dialog__btn--secondary"
              onClick={() => setPickerOpen(true)}
            >
              {t('safety.openPicker')}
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
              return (
                <li key={assignment.profile_id} className="studio-cr-assignment">
                  <div className="studio-cr-assignment__head">
                    <p className="studio-cr-assignment__name">
                      {assignmentTitle(assignment, locale) || t('unnamedProfile')}
                    </p>
                    <div className="studio-cr-assignment__actions">
                      {canAssign && pendingOnly ? (
                        <>
                          <button
                            type="button"
                            className="studio-confirm-dialog__btn--secondary"
                            disabled={index === 0}
                            onClick={() =>
                              setSelectedIds((ids) => reorderProfileIds(ids, index, index - 1))
                            }
                          >
                            {t('safety.moveUp')}
                          </button>
                          <button
                            type="button"
                            className="studio-confirm-dialog__btn--secondary"
                            disabled={index === selectedIds.length - 1}
                            onClick={() =>
                              setSelectedIds((ids) => reorderProfileIds(ids, index, index + 1))
                            }
                          >
                            {t('safety.moveDown')}
                          </button>
                          <button
                            type="button"
                            className="studio-confirm-dialog__btn--secondary"
                            onClick={() =>
                              setSelectedIds((ids) => ids.filter((id) => id !== assignment.profile_id))
                            }
                          >
                            {t('safety.remove')}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {!assignment.has_public_approved_version ? (
                    <p className="studio-form__error">{t('safety.unapprovedCannotAssign')}</p>
                  ) : null}
                  {approved ? (
                    <SafetyGuidanceSections
                      content={approved}
                      lang={locale}
                      headingIdPrefix={`cr-safety-${assignment.profile_id}`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="studio-cr-dialog__actions">
        {canAssign && pendingOnly ? (
          <button
            type="button"
            className="studio-form__submit"
            disabled={!dirty || busy}
            onClick={() => void saveAssignments()}
          >
            {busy ? t('safety.savingAssignments') : t('safety.saveAssignments')}
          </button>
        ) : null}
        {canConfirm && pendingOnly ? (
          <button
            type="button"
            className="studio-form__submit"
            disabled={selectedIds.length === 0 || busy}
            onClick={() => setConfirmOpen(true)}
          >
            {t('safety.confirmReview')}
          </button>
        ) : null}
        {dirty ? (
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            onClick={() => setDiscardOpen(true)}
          >
            {t('safety.discardLocal')}
          </button>
        ) : null}
      </div>

      <p className="studio-cr-phase-note">{t('safety.saveVsConfirmNote')}</p>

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
                has_public_approved_version: profile.has_approved_version,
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
        canAttachToSession={canAssign && pendingOnly}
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
                  has_public_approved_version: true,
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
        title={t('safety.confirmTitle')}
        message={t('safety.confirmBody')}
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
