'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import { parseContentReviewApiFailure } from '@/lib/api/studioContentReview';
import {
  approveAndAttachSafetyVersion,
  approveSafetyVersion,
  cloneSafetyProfile,
  createSafetyProfile,
  createSafetyProfileDraft,
  fetchSafetyProfile,
  fetchSafetyVersionImpact,
  patchSafetyVersion,
  type SafetyImpactResponse,
  type SafetyProfileDetail,
  type SessionSafetyResponse,
} from '@/lib/api/studioContentReviewSafety';
import {
  SAFETY_DISPLAY_POLICY_OPTIONS,
  displayPolicyHelpKey,
  displayPolicyLabelKey,
  emptySafetyProfileForm,
  formFromProfileDetail,
  formFromVersion,
  missingBilingualApprovalFields,
  safetyFormsEqual,
  toSafetyDraftBody,
  type SafetyProfileFormState,
} from '@/lib/studio/safetyProfileEditor';

type Mode = 'create' | 'edit-draft' | 'clone' | 'new-version';

type Props = {
  open: boolean;
  mode: Mode;
  profileId?: number | null;
  sessionId?: number | string | null;
  canApprove: boolean;
  canAttachToSession: boolean;
  onClose: () => void;
  onSaved: (detail: SafetyProfileDetail) => void;
  onAttached?: (payload: SessionSafetyResponse) => void;
  /** Reports unsaved draft edits so the workspace can protect navigation. */
  registerDirty?: (dirty: boolean) => void;
};

type ContentLang = 'he' | 'en';

const FIELD_DEFS: Array<{
  key: 'title' | 'before' | 'stop' | 'after_stop' | 'urgent_help';
  labelKey: string;
  rows?: number;
}> = [
  { key: 'title', labelKey: 'safety.fieldTitle' },
  { key: 'before', labelKey: 'safety.fieldBefore', rows: 4 },
  { key: 'stop', labelKey: 'safety.fieldStop', rows: 4 },
  { key: 'after_stop', labelKey: 'safety.fieldAfterStop', rows: 4 },
  { key: 'urgent_help', labelKey: 'safety.fieldUrgentHelp', rows: 3 },
];

export default function SafetyProfileEditorDialog({
  open,
  mode,
  profileId,
  sessionId,
  canApprove,
  canAttachToSession,
  onClose,
  onSaved,
  onAttached,
  registerDirty,
}: Props) {
  const t = useTranslations('contentReview');
  const { locale } = useStudioLocale();
  const dir = locale === 'he' ? 'rtl' : 'ltr';
  const { getIdToken } = useAuth();
  const titleId = useId();
  const [form, setForm] = useState<SafetyProfileFormState>(emptySafetyProfileForm);
  const [baseline, setBaseline] = useState<SafetyProfileFormState>(emptySafetyProfileForm);
  const [detail, setDetail] = useState<SafetyProfileDetail | null>(null);
  const [contentLang, setContentLang] = useState<ContentLang>(locale === 'he' ? 'he' : 'en');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [impact, setImpact] = useState<SafetyImpactResponse | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [contentUnavailable, setContentUnavailable] = useState(false);

  const dirty = !safetyFormsEqual(form, baseline);
  const missing = useMemo(() => missingBilingualApprovalFields(form), [form]);
  const draftVersion = detail?.open_draft_content;

  useEffect(() => {
    registerDirty?.(open && dirty);
    return () => {
      registerDirty?.(false);
    };
  }, [open, dirty, registerDirty]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setError(null);
      setConflict(false);
      setContentUnavailable(false);
      setImpact(null);
      setImpactOpen(false);
      if (mode === 'create') {
        const empty = emptySafetyProfileForm();
        setForm(empty);
        setBaseline(empty);
        setDetail(null);
        return;
      }
      if (!profileId) return;
      setLoading(true);
      try {
        const token = await getIdToken();
        const loaded = await fetchSafetyProfile(profileId, token);
        if (cancelled) return;
        setDetail(loaded);
        if (mode === 'clone') {
          const source = loaded.current_approved_content ?? loaded.open_draft_content;
          if (!source) {
            setContentUnavailable(true);
            setError(t('safety.missingGuidanceContent'));
            const empty = emptySafetyProfileForm();
            setForm(empty);
            setBaseline(empty);
            return;
          }
          const next = formFromVersion(source, '');
          setForm(next);
          setBaseline(emptySafetyProfileForm());
        } else if (mode === 'new-version') {
          if (loaded.open_draft_content) {
            // One-open-draft policy: open the existing draft instead of failing later.
            const next = formFromProfileDetail(loaded);
            setForm(next);
            setBaseline(next);
            setError(t('safety.openDraftAlreadyExists'));
          } else if (!loaded.current_approved_content) {
            setContentUnavailable(true);
            setError(t('safety.missingGuidanceContent'));
            const empty = emptySafetyProfileForm();
            setForm(empty);
            setBaseline(empty);
          } else {
            const next = formFromVersion(loaded.current_approved_content, loaded.code);
            setForm(next);
            setBaseline(next);
          }
        } else {
          const source = loaded.open_draft_content ?? loaded.current_approved_content;
          if (!source && mode === 'edit-draft') {
            setContentUnavailable(true);
            setError(t('safety.missingGuidanceContent'));
            const empty = emptySafetyProfileForm();
            setForm(empty);
            setBaseline(empty);
            return;
          }
          const next = formFromProfileDetail(loaded);
          setForm(next);
          setBaseline(next);
        }
      } catch (err) {
        if (!cancelled) setError(parseContentReviewApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, mode, profileId, getIdToken, t]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving && !busyAction) {
        requestClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, saving, busyAction, dirty]);

  function updateField<K extends keyof SafetyProfileFormState>(key: K, value: SafetyProfileFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function requestClose() {
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  }

  async function saveDraft() {
    if (contentUnavailable) return;
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      let next: SafetyProfileDetail;
      if (mode === 'create') {
        next = await createSafetyProfile(toSafetyDraftBody(form, { includeCode: true }), token);
      } else if (mode === 'clone' && profileId) {
        next = await cloneSafetyProfile(
          profileId,
          toSafetyDraftBody(form, { includeCode: true }),
          token,
        );
      } else if (mode === 'new-version' && profileId) {
        if (draftVersion) {
          next = await patchSafetyVersion(
            draftVersion.id,
            {
              ...toSafetyDraftBody(form),
              expected_updated_at: draftVersion.updated_at ?? '',
            },
            token,
          );
        } else {
          next = await createSafetyProfileDraft(profileId, toSafetyDraftBody(form), token);
        }
      } else if (draftVersion) {
        next = await patchSafetyVersion(
          draftVersion.id,
          {
            ...toSafetyDraftBody(form),
            expected_updated_at: draftVersion.updated_at ?? '',
          },
          token,
        );
      } else if (profileId) {
        next = await createSafetyProfileDraft(profileId, toSafetyDraftBody(form), token);
      } else {
        throw new Error('Missing profile context.');
      }
      setDetail(next);
      const synced = formFromProfileDetail(next);
      setForm(synced);
      setBaseline(synced);
      onSaved(next);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409 || failure.code === 'conflict') {
        setConflict(true);
        if (profileId && (mode === 'new-version' || !draftVersion)) {
          try {
            const token = await getIdToken();
            const existing = await fetchSafetyProfile(profileId, token);
            if (existing.open_draft_content) {
              setDetail(existing);
              const synced = formFromProfileDetail(existing);
              setForm(synced);
              setBaseline(synced);
              setError(t('safety.openDraftAlreadyExists'));
              return;
            }
          } catch {
            // Fall through to generic conflict messaging.
          }
        }
      }
      setError(failure.detail);
    } finally {
      setSaving(false);
    }
  }

  async function loadImpact() {
    if (!draftVersion) {
      setError(t('safety.saveDraftBeforeApprove'));
      return;
    }
    if (dirty) {
      setError(t('safety.saveBeforeImpact'));
      return;
    }
    setBusyAction('impact');
    setError(null);
    try {
      const token = await getIdToken();
      const payload = await fetchSafetyVersionImpact(draftVersion.id, token);
      setImpact(payload);
      setImpactOpen(true);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setBusyAction(null);
    }
  }

  async function approve(attach: boolean) {
    if (!impact?.confirmation_token || !draftVersion) return;
    setBusyAction(attach ? 'approve-attach' : 'approve');
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const body = {
        expected_catalog_revision: impact.confirmation_token.expected_catalog_revision,
        expected_updated_at: impact.confirmation_token.expected_version_updated_at,
      };
      if (attach && sessionId) {
        const attached = await approveAndAttachSafetyVersion(
          sessionId,
          {
            version_id: impact.confirmation_token.version_id,
            ...body,
          },
          token,
        );
        // Approving + attaching never confirms session safety; parent merges without wiping local work.
        onAttached?.(attached);
      } else {
        const next = await approveSafetyVersion(draftVersion.id, body, token);
        setDetail(next);
        const synced = formFromProfileDetail(next);
        setForm(synced);
        setBaseline(synced);
        onSaved(next);
      }
      setImpactOpen(false);
      setImpact(null);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409 || failure.code === 'conflict') {
        setConflict(true);
        // Never auto-retry approval with a fresh token — require renewed impact review.
        setImpact(null);
        setImpactOpen(false);
      }
      setError(failure.detail);
    } finally {
      setBusyAction(null);
    }
  }

  async function reloadAfterConflict() {
    if (!profileId) return;
    setBusyAction('reload');
    try {
      const token = await getIdToken();
      const loaded = await fetchSafetyProfile(profileId, token);
      setDetail(loaded);
      const synced = formFromProfileDetail(loaded);
      setForm(synced);
      setBaseline(synced);
      setConflict(false);
      setError(null);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setBusyAction(null);
    }
  }

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="studio-cr-dialog__backdrop" dir={dir} lang={locale} onClick={requestClose}>
      <div
        className="studio-cr-dialog studio-cr-dialog--fullscreen"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="studio-cr-dialog__header">
          <h2 id={titleId} className="studio-cr-dialog__title">
            {mode === 'create'
              ? t('safety.createTitle')
              : mode === 'clone'
                ? t('safety.cloneTitle')
                : mode === 'new-version'
                  ? t('safety.newVersionTitle')
                  : t('safety.editDraftTitle')}
          </h2>
          <button type="button" className="studio-cr-dialog__close" onClick={requestClose}>
            {t('safety.close')}
          </button>
        </header>

        {mode === 'clone' ? <p className="studio-cr-phase-note">{t('safety.cloneNote')}</p> : null}
        {mode === 'new-version' ? (
          <p className="studio-cr-phase-note">{t('safety.newVersionNote')}</p>
        ) : null}

        {loading ? <p role="status">{t('safety.loadingEditor')}</p> : null}
        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}
        {conflict ? (
          <div className="studio-cr-conflict" role="alert">
            <p>{t('safety.conflictBody')}</p>
            <button
              type="button"
              className="studio-form__submit"
              disabled={busyAction === 'reload'}
              onClick={() => void reloadAfterConflict()}
            >
              {t('safety.reloadServer')}
            </button>
          </div>
        ) : null}

        <div className="studio-cr-lang-tabs" role="tablist" aria-label={t('safety.contentLangAria')}>
          {(['he', 'en'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              role="tab"
              aria-selected={contentLang === lang}
              className={`studio-cr-steps__btn${contentLang === lang ? ' studio-cr-steps__btn--active' : ''}`}
              onClick={() => setContentLang(lang)}
            >
              {lang === 'he' ? t('languageHe') : t('languageEn')}
            </button>
          ))}
        </div>

        <div className="studio-cr-editor-grid" dir={contentLang === 'he' ? 'rtl' : 'ltr'} lang={contentLang}>
          {FIELD_DEFS.map((field) => {
            const name = `${field.key}_${contentLang}` as keyof SafetyProfileFormState;
            const value = String(form[name] ?? '');
            return (
              <label key={name} className="studio-form__field">
                <span>{t(field.labelKey)}</span>
                {field.rows ? (
                  <textarea
                    rows={field.rows}
                    value={value}
                    onChange={(event) => updateField(name, event.target.value)}
                  />
                ) : (
                  <input
                    type="text"
                    value={value}
                    onChange={(event) => updateField(name, event.target.value)}
                  />
                )}
              </label>
            );
          })}
        </div>

        <div className="studio-cr-editor-options">
          <fieldset className="studio-form__field">
            <legend>{t('safety.displayPolicy')}</legend>
            {SAFETY_DISPLAY_POLICY_OPTIONS.map((policy) => (
              <label key={policy} className="studio-cr-radio">
                <input
                  type="radio"
                  name="display_policy"
                  checked={form.display_policy === policy}
                  onChange={() => updateField('display_policy', policy)}
                />
                <span>
                  <strong>{t(displayPolicyLabelKey(policy))}</strong>
                  <br />
                  {t(displayPolicyHelpKey(policy))}
                </span>
              </label>
            ))}
          </fieldset>
          <label className="studio-cr-checkbox">
            <input
              type="checkbox"
              checked={form.requires_acknowledgement}
              onChange={(event) => updateField('requires_acknowledgement', event.target.checked)}
            />
            <span>
              <strong>{t('safety.requiresAck')}</strong>
              <br />
              {t('safety.requiresAckHelp')}
            </span>
          </label>
        </div>

        {missing.length > 0 ? (
          <p className="studio-cr-phase-note">{t('safety.missingForApproval', { count: missing.length })}</p>
        ) : (
          <p className="studio-cr-phase-note studio-cr-readiness__note--ok">{t('safety.readyForApproval')}</p>
        )}

        <div className="studio-cr-dialog__actions">
          <button
            type="button"
            className="studio-form__submit"
            disabled={saving || Boolean(busyAction) || contentUnavailable}
            onClick={() => void saveDraft()}
          >
            {saving ? t('safety.savingDraft') : t('safety.saveDraft')}
          </button>
          {canApprove ? (
            <button
              type="button"
              className="studio-confirm-dialog__btn--secondary"
              disabled={Boolean(busyAction) || saving || contentUnavailable}
              onClick={() => void loadImpact()}
            >
              {t('safety.previewImpact')}
            </button>
          ) : null}
        </div>

        {impactOpen && impact ? (
          <section className="studio-cr-impact" aria-label={t('safety.impactTitle')}>
            <h3>{t('safety.impactTitle')}</h3>
            <p>
              {t('safety.impactUsage', {
                guided: impact.usage.guided_active_assignments,
                unguided: impact.usage.unguided_active_assignments,
                total: impact.usage.total_active_assignments,
              })}
            </p>
            {impact.missing_bilingual_fields.length > 0 ? (
              <p className="studio-form__error">
                {t('safety.impactMissing', { count: impact.missing_bilingual_fields.length })}
              </p>
            ) : null}
            <ul>
              {impact.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <div className="studio-cr-dialog__actions">
              <button
                type="button"
                className="studio-form__submit"
                disabled={!impact.approval_ready || Boolean(busyAction) || !impact.confirmation_token}
                onClick={() => void approve(false)}
              >
                {busyAction === 'approve' ? t('safety.approving') : t('safety.approveProfile')}
              </button>
              {canAttachToSession && sessionId ? (
                <button
                  type="button"
                  className="studio-form__submit"
                  disabled={!impact.approval_ready || Boolean(busyAction) || !impact.confirmation_token}
                  onClick={() => void approve(true)}
                >
                  {busyAction === 'approve-attach'
                    ? t('safety.approvingAttach')
                    : t('safety.approveAndAttach')}
                </button>
              ) : null}
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                onClick={() => setImpactOpen(false)}
              >
                {t('safety.close')}
              </button>
            </div>
            <p className="studio-cr-phase-note">{t('safety.approveDoesNotConfirm')}</p>
          </section>
        ) : null}
      </div>

      <StudioConfirmDialog
        open={discardOpen}
        title={t('safety.discardTitle')}
        message={t('safety.discardBody')}
        cancelLabel={t('safety.keepEditing')}
        confirmLabel={t('safety.discardConfirm')}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          setDiscardOpen(false);
          onClose();
        }}
      />
    </div>,
    document.body,
  );
}
