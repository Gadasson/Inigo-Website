'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import GuidedSessionDurationField from '@/components/studio/GuidedSessionDurationField';
import GuidedSessionLibraryTopicsField from '@/components/studio/GuidedSessionLibraryTopicsField';
import GuidedSessionTimeSuitabilityField from '@/components/studio/GuidedSessionTimeSuitabilityField';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
  overlayEditorialPermittedActions,
  parseContentReviewApiFailure,
  type ContentReviewStatus,
} from '@/lib/api/studioContentReview';
import {
  fetchEditorialMetadata,
  patchEditorialMetadata,
  previewMetadataSafetyImpact,
  type EditorialMetadataResponse,
  type MetadataPatchBody,
} from '@/lib/api/studioContentReviewEditorial';
import { useGuidedSessionTaxonomy } from '@/hooks/useGuidedSessionTaxonomy';
import {
  GUIDED_SESSION_ACCESS_TIERS,
  GUIDED_SESSION_DIFFICULTIES,
  GUIDED_SESSION_LANGUAGES,
  GUIDED_SESSION_SOUND_GENDERS,
} from '@/lib/studio/guidedSessionOptions';
import {
  getFocusOptionsForPractice,
  getLibraryTopicsForPractice,
} from '@/lib/studio/guidedSessionTaxonomy';
import { localizePrimaryCategoryLabel } from '@/lib/studio/guidedSessionTaxonomyLabels';
import {
  buildMetadataPatch,
  formFromMetadataValues,
  metadataFormsEqual,
  metadataImpactRequiresExplicitSafetyConfirmation,
  metadataPatchAfterExplicitSafetyConfirmation,
  type MetadataEditorForm,
} from '@/lib/studio/contentReviewMetadataEditor';
import {
  isConcurrencyConflict,
  isPostPublicationReviewStatus,
  isSafetyReconfirmationRequired,
  reviewerCanEditEditorialMetadata,
  type ContentReviewEditorialSummary,
} from '@/lib/studio/contentReviewLifecycle';
import type { TimeSuitabilityValue } from '@/lib/studio/timeSuitability';
import { normalizeTimeSuitability } from '@/lib/studio/timeSuitability';

type Props = {
  sessionId: number | string;
  reviewStatus: ContentReviewStatus;
  editorialStatus?: string | null;
  editorial?: ContentReviewEditorialSummary | null;
  concurrencyToken: string;
  onConcurrencyToken: (token: string) => void;
  onSaved: (payload: EditorialMetadataResponse) => void;
  registerDirty?: (dirty: boolean) => void;
  registerBusy?: (busy: boolean) => void;
  registerConflict?: (conflict: boolean) => void;
};

export default function ContentReviewMetadataStep({
  sessionId,
  reviewStatus,
  editorialStatus,
  editorial = null,
  concurrencyToken,
  onConcurrencyToken,
  onSaved,
  registerDirty,
  registerBusy,
  registerConflict,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { getIdToken } = useAuth();
  const { taxonomy, loading: taxonomyLoading } = useGuidedSessionTaxonomy();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [server, setServer] = useState<EditorialMetadataResponse | null>(null);
  const [form, setForm] = useState<MetadataEditorForm | null>(null);
  const [baseline, setBaseline] = useState<MetadataEditorForm | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [impactOpen, setImpactOpen] = useState(false);
  const [pendingPatch, setPendingPatch] = useState<MetadataPatchBody | null>(null);
  const [impactFields, setImpactFields] = useState<string[]>([]);
  const [discardOpen, setDiscardOpen] = useState(false);

  const gatedEditorial = overlayEditorialPermittedActions(
    editorial,
    server?.permitted_actions,
  );
  const canEdit = reviewerCanEditEditorialMetadata({
    permissions: server?.permissions,
    editorial: gatedEditorial,
    reviewStatus,
    editorialStatus,
  });
  const dirty = Boolean(form && baseline && !metadataFormsEqual(form, baseline));

  useEffect(() => {
    registerDirty?.(dirty);
  }, [dirty, registerDirty]);

  useEffect(() => {
    registerBusy?.(saving || loading);
  }, [saving, loading, registerBusy]);

  useEffect(() => {
    registerConflict?.(conflict);
  }, [conflict, registerConflict]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setConflict(false);
      try {
        const token = await getIdToken();
        const payload = await fetchEditorialMetadata(sessionId, token);
        if (cancelled) return;
        const nextForm = formFromMetadataValues(payload.values);
        setServer(payload);
        setForm(nextForm);
        setBaseline(nextForm);
        onConcurrencyToken(payload.concurrency.expected_updated_at || concurrencyToken);
      } catch (err) {
        if (!cancelled) setError(parseContentReviewApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, getIdToken]);

  const practices = taxonomy?.practices ?? [];
  const topics = useMemo(
    () => getLibraryTopicsForPractice(taxonomy, form?.primary_category ?? ''),
    [taxonomy, form?.primary_category],
  );
  const focuses = useMemo(
    () => getFocusOptionsForPractice(taxonomy, form?.primary_category || form?.category || ''),
    [taxonomy, form?.primary_category, form?.category],
  );

  function update<K extends keyof MetadataEditorForm>(key: K, value: MetadataEditorForm[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function reloadFromServer() {
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await fetchEditorialMetadata(sessionId, token);
      const nextForm = formFromMetadataValues(payload.values);
      setServer(payload);
      setForm(nextForm);
      setBaseline(nextForm);
      onConcurrencyToken(payload.concurrency.expected_updated_at);
      onSaved(payload);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setSaving(false);
    }
  }

  async function commitPatch(patch: MetadataPatchBody) {
    setSaving(true);
    setError(null);
    setConflict(false);
    setFieldErrors({});
    try {
      const token = await getIdToken();
      const payload = await patchEditorialMetadata(sessionId, patch, token);
      const nextForm = formFromMetadataValues(payload.values);
      setServer(payload);
      setForm(nextForm);
      setBaseline(nextForm);
      onConcurrencyToken(payload.concurrency.expected_updated_at);
      onSaved(payload);
      setImpactOpen(false);
      setPendingPatch(null);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (isSafetyReconfirmationRequired(failure)) {
        const unconfirmed = { ...patch };
        delete unconfirmed.confirm_safety;
        setPendingPatch(unconfirmed);
        setImpactOpen(true);
        setError(null);
        setConflict(false);
        return;
      }
      if (isConcurrencyConflict(failure)) setConflict(true);
      if (failure.field) {
        setFieldErrors({ [failure.field]: failure.detail });
      }
      setError(failure.detail);
    } finally {
      setSaving(false);
    }
  }

  async function requestSave() {
    if (!form || !baseline || !canEdit) return;
    const patch = buildMetadataPatch(baseline, form, concurrencyToken);
    if (!patch) return;

    setSaving(true);
    setError(null);
    try {
      const token = await getIdToken();
      const impactBody = { ...patch };
      delete (impactBody as { expected_updated_at?: string }).expected_updated_at;
      delete (impactBody as { confirm_safety?: boolean }).confirm_safety;
      const impact = await previewMetadataSafetyImpact(sessionId, impactBody, token);
      if (metadataImpactRequiresExplicitSafetyConfirmation(impact)) {
        setImpactFields(impact.changed_material_fields);
        setPendingPatch(patch);
        setImpactOpen(true);
        setSaving(false);
        return;
      }
      await commitPatch(patch);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
      setSaving(false);
    }
  }

  if (loading || !form) {
    return (
      <div className="studio-cr-step">
        <p role="status">{t('metadata.loading')}</p>
      </div>
    );
  }

  return (
    <div className="studio-cr-step">
      <h2 className="studio-cr-step__title">{t('steps.details')}</h2>
      <p className="studio-cr-step__lede">{t('metadata.lede')}</p>

      {!canEdit ? (
        <p className="studio-form__error" role="alert">
          {reviewStatus === 'live' || reviewStatus === 'offline'
            ? t('metadata.liveReadOnly')
            : t('metadata.lifecycleBlocked')}
        </p>
      ) : null}

      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}
      {conflict ? (
        <div className="studio-cr-conflict" role="alert">
          <p>{t('metadata.conflictBody')}</p>
          <button type="button" className="studio-form__submit" disabled={saving} onClick={() => void reloadFromServer()}>
            {t('metadata.reloadServer')}
          </button>
        </div>
      ) : null}

      <section className="studio-cr-block">
        <h3 className="studio-cr-block__title">{t('metadata.sectionBasic')}</h3>
        <label className="studio-form__field">
          <span>{t('fields.title')}</span>
          <input
            type="text"
            data-cr-field="title"
            value={form.title}
            disabled={!canEdit || saving}
            onChange={(event) => update('title', event.target.value)}
          />
          {fieldErrors.title ? <span className="studio-form__error">{fieldErrors.title}</span> : null}
        </label>
        <label className="studio-form__field">
          <span>{t('fields.description')}</span>
          <textarea
            rows={5}
            value={form.description}
            disabled={!canEdit || saving}
            onChange={(event) => update('description', event.target.value)}
          />
        </label>
        <GuidedSessionDurationField
          durationMm={form.durationMm}
          durationSs={form.durationSs}
          isFromMedia={false}
          mediaSource={null}
          disabled={!canEdit || saving}
          onChange={(event) => {
            const { name, value } = event.target;
            if (name === 'durationMm') update('durationMm', value);
            if (name === 'durationSs') update('durationSs', value);
          }}
        />
        <label className="studio-form__field">
          <span>{t('fields.language')}</span>
          <select
            value={form.language}
            disabled={!canEdit || saving}
            onChange={(event) => update('language', event.target.value)}
          >
            {GUIDED_SESSION_LANGUAGES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.value === 'he' ? t('languageHe') : t('languageEn')}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('fields.difficulty')}</span>
          <select
            value={form.difficulty}
            disabled={!canEdit || saving}
            onChange={(event) => update('difficulty', event.target.value)}
          >
            {GUIDED_SESSION_DIFFICULTIES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(`metadata.difficulty.${option.value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('fields.instructor')}</span>
          <input
            type="text"
            value={form.instructor}
            disabled={!canEdit || saving}
            onChange={(event) => update('instructor', event.target.value)}
          />
        </label>
      </section>

      <section className="studio-cr-block">
        <h3 className="studio-cr-block__title">{t('metadata.sectionClassification')}</h3>
        <label className="studio-form__field">
          <span>{t('fields.primaryCategory')}</span>
          <select
            value={form.primary_category}
            disabled={!canEdit || saving || taxonomyLoading}
            onChange={(event) => {
              const next = event.target.value;
              update('primary_category', next);
              update('category', next);
              if (form.classificationMode === 'library_topics') {
                update('library_topic_codes', []);
              } else {
                update('sub_category_codes', []);
              }
            }}
          >
            <option value="">{t('metadata.selectCategory')}</option>
            {practices.map((practice) => (
              <option key={practice.code} value={practice.code}>
                {localizePrimaryCategoryLabel(
                  practice.code,
                  practice.label,
                  locale,
                  practice.translationKey,
                )}
              </option>
            ))}
          </select>
        </label>

        {taxonomy?.libraryTopicsSupported ? (
          <>
            <p className="studio-cr-phase-note">{t('metadata.classificationTopicsNote')}</p>
            <GuidedSessionLibraryTopicsField
              topics={topics}
              selected={form.library_topic_codes}
              disabled={!canEdit || saving}
              onToggle={(code) => {
                update('classificationMode', 'library_topics');
                update(
                  'library_topic_codes',
                  form.library_topic_codes.includes(code)
                    ? form.library_topic_codes.filter((item) => item !== code)
                    : [...form.library_topic_codes, code],
                );
                update('sub_category_codes', []);
              }}
            />
          </>
        ) : (
          <label className="studio-form__field">
            <span>{t('fields.subCategories')}</span>
            <select
              value={form.sub_category_codes[0] ?? ''}
              disabled={!canEdit || saving}
              onChange={(event) => {
                const code = event.target.value;
                update('classificationMode', 'sub_categories');
                update('sub_category_codes', code ? [code] : []);
                update('library_topic_codes', []);
              }}
            >
              <option value="">{t('metadata.selectFocus')}</option>
              {focuses.map((focus) => (
                <option key={focus.code} value={focus.code}>
                  {focus.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <GuidedSessionTimeSuitabilityField
          value={normalizeTimeSuitability(form.time_suitability)}
          disabled={!canEdit || saving}
          onChange={(next) => update('time_suitability', next as TimeSuitabilityValue[])}
        />

        <label className="studio-form__field">
          <span>{t('fields.tags')}</span>
          <input
            type="text"
            value={form.tagsText}
            disabled={!canEdit || saving}
            onChange={(event) => update('tagsText', event.target.value)}
            placeholder={t('metadata.tagsPlaceholder')}
          />
        </label>
      </section>

      <section className="studio-cr-block">
        <button
          type="button"
          className="studio-confirm-dialog__btn--secondary"
          onClick={() => setShowAdvanced((value) => !value)}
        >
          {showAdvanced ? t('metadata.hideAdvanced') : t('metadata.showAdvanced')}
        </button>
        {showAdvanced ? (
          <div className="studio-cr-advanced">
            <h3 className="studio-cr-block__title">{t('metadata.sectionAdditional')}</h3>
            <label className="studio-form__field">
              <span>{t('fields.environment')}</span>
              <input
                type="text"
                value={form.environment}
                disabled={!canEdit || saving}
                onChange={(event) => update('environment', event.target.value)}
              />
            </label>
            <label className="studio-form__field">
              <span>{t('fields.backgroundMusic')}</span>
              <input
                type="text"
                value={form.background_music}
                disabled={!canEdit || saving}
                onChange={(event) => update('background_music', event.target.value)}
              />
            </label>
            <label className="studio-form__field">
              <span>{t('fields.backgroundMusicCreator')}</span>
              <input
                type="text"
                value={form.background_music_creator}
                disabled={!canEdit || saving}
                onChange={(event) => update('background_music_creator', event.target.value)}
              />
            </label>
            <label className="studio-form__field">
              <span>{t('fields.soundGender')}</span>
              <select
                value={form.sound_gender}
                disabled={!canEdit || saving}
                onChange={(event) => update('sound_gender', event.target.value)}
              >
                <option value="">{t('metadata.selectOption')}</option>
                {GUIDED_SESSION_SOUND_GENDERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(`metadata.soundGender.${option.value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="studio-form__field">
              <span>{t('fields.accessTier')}</span>
              <select
                value={form.access_tier}
                disabled={!canEdit || saving}
                onChange={(event) => update('access_tier', event.target.value)}
              >
                {GUIDED_SESSION_ACCESS_TIERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(`metadata.accessTier.${option.value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="studio-form__field">
              <span>{t('metadata.practiceStartAudio')}</span>
              <input
                type="number"
                min={0}
                value={form.practice_start_audio_seconds}
                disabled={!canEdit || saving}
                onChange={(event) => update('practice_start_audio_seconds', event.target.value)}
              />
            </label>
            <label className="studio-form__field">
              <span>{t('metadata.practiceStartVideo')}</span>
              <input
                type="number"
                min={0}
                value={form.practice_start_video_seconds}
                disabled={!canEdit || saving}
                onChange={(event) => update('practice_start_video_seconds', event.target.value)}
              />
            </label>
          </div>
        ) : null}
      </section>

      <div className="studio-cr-dialog__actions">
        {canEdit ? (
          <button
            type="button"
            className="studio-form__submit"
            disabled={!dirty || saving}
            onClick={() => void requestSave()}
          >
            {saving ? t('metadata.saving') : t('metadata.save')}
          </button>
        ) : null}
        {dirty ? (
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            onClick={() => setDiscardOpen(true)}
          >
            {t('metadata.discard')}
          </button>
        ) : null}
        <p className="studio-cr-phase-note" role="status">
          {dirty ? t('metadata.unsaved') : t('metadata.saved')}
        </p>
      </div>

      <StudioConfirmDialog
        open={impactOpen}
        title={t('metadata.safetyImpactTitle')}
        message={
          impactFields.length > 0
            ? `${
                isPostPublicationReviewStatus(reviewStatus)
                  ? t('metadata.liveSafetyImpactBody')
                  : t('metadata.safetyImpactBody')
              }\n\n${t('metadata.safetyImpactFields', {
                fields: impactFields.join(', '),
              })}`
            : isPostPublicationReviewStatus(reviewStatus)
              ? t('metadata.liveSafetyImpactBody')
              : t('metadata.safetyImpactBody')
        }
        cancelLabel={t('metadata.backToEdit')}
        confirmLabel={
          isPostPublicationReviewStatus(reviewStatus)
            ? t('metadata.liveSafetyImpactConfirm')
            : t('metadata.saveAndContinue')
        }
        confirmBusy={saving}
        confirmBusyLabel={t('metadata.saving')}
        onCancel={() => {
          setImpactOpen(false);
          setPendingPatch(null);
        }}
        onConfirm={() => {
          if (!pendingPatch) return;
          void commitPatch(
            metadataPatchAfterExplicitSafetyConfirmation(pendingPatch, reviewStatus),
          );
        }}
      />

      <StudioConfirmDialog
        open={discardOpen}
        title={t('metadata.discardTitle')}
        message={t('metadata.discardBody')}
        cancelLabel={t('metadata.keepEditing')}
        confirmLabel={t('metadata.discardConfirm')}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          if (baseline) setForm(baseline);
          setDiscardOpen(false);
        }}
      />
    </div>
  );
}
