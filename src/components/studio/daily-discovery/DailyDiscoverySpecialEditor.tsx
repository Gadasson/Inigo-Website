'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  activateDailyDiscoverySpecial,
  cancelDailyDiscoverySpecial,
  createDailyDiscoveryDraft,
  createDailyDiscoverySpecial,
  fetchDailyDiscoverySpecial,
  parseDailyDiscoveryApiFailure,
  previewDailyDiscoverySpecial,
  publishDailyDiscoveryVersion,
  saveDailyDiscoveryDraft,
  updateDailyDiscoverySpecial,
  type DailyDiscoveryLanguage,
  type DailyDiscoveryPerms,
  type DailyDiscoveryProblem,
  type DailyDiscoverySpecialPlacement,
  type DailyDiscoverySpecialPreview,
  type DailyDiscoveryVersion,
} from '@/lib/api/studioDailyDiscovery';
import {
  buildSaveDraftBody,
  canEditDailyDiscovery,
  canPublishDailyDiscovery,
  formStateFromVersion,
  problemsForOptionField,
  type DailyDiscoveryFormState,
} from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryTargetFields from './DailyDiscoveryTargetFields';
import DailyDiscoveryVersionPreview from './DailyDiscoveryVersionPreview';

type Props = {
  placementId?: number;
  initialLanguage?: DailyDiscoveryLanguage;
};

export default function DailyDiscoverySpecialEditor({
  placementId,
  initialLanguage = 'he',
}: Props) {
  const t = useTranslations('dailyDiscovery');
  const router = useRouter();
  const { getIdToken } = useAuth();
  const { dailyDiscovery: bootstrapAccess } = useStudioAccess();
  const isNew = placementId == null;

  const [language, setLanguage] = useState<DailyDiscoveryLanguage>(initialLanguage);
  const [placementDate, setPlacementDate] = useState('');
  const [label, setLabel] = useState('');
  const [placement, setPlacement] = useState<DailyDiscoverySpecialPlacement | null>(null);
  const [preview, setPreview] = useState<DailyDiscoverySpecialPreview | null>(null);
  const [access, setAccess] = useState<DailyDiscoveryPerms>(bootstrapAccess);
  const [form, setForm] = useState<DailyDiscoveryFormState>(formStateFromVersion(null));
  const [draftRevision, setDraftRevision] = useState(0);
  const [editingVersionId, setEditingVersionId] = useState<number | null>(null);
  const [problems, setProblems] = useState<DailyDiscoveryProblem[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canEditEffective = canEditDailyDiscovery(isNew ? bootstrapAccess : access);
  const canPublish = canPublishDailyDiscovery(isNew ? bootstrapAccess : access);

  const applyVersion = (version: DailyDiscoveryVersion) => {
    setForm(formStateFromVersion(version));
    setDraftRevision(version.draft_revision);
    setEditingVersionId(version.status === 'draft' ? version.version_id : null);
    setProblems(version.problems ?? []);
  };

  const load = useCallback(async () => {
    if (placementId == null) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const [detail, previewResponse] = await Promise.all([
        fetchDailyDiscoverySpecial(placementId, { language }, token),
        previewDailyDiscoverySpecial(placementId, { language }, token),
      ]);
      setPlacement(detail.placement);
      setAccess(detail.access);
      setPlacementDate(detail.placement.placement_date);
      setLabel(detail.placement.label || '');
      setPreview(previewResponse);
      const active =
        detail.placement.draft_version ?? detail.placement.published_version ?? null;
      if (active) applyVersion(active);
      else {
        setForm(formStateFromVersion(null));
        setEditingVersionId(null);
        setProblems([]);
      }
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setLoading(false);
    }
  }, [placementId, language, getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateOption = (index: 0 | 1, patch: Partial<DailyDiscoveryFormState['options'][0]>) => {
    setForm((current) => {
      const options = [...current.options] as DailyDiscoveryFormState['options'];
      options[index] = { ...options[index], ...patch };
      return { ...current, options };
    });
  };

  const onCreate = async () => {
    if (!placementDate) {
      setError(t('specialDateRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoverySpecial(
        {
          placement_date: placementDate,
          label,
          language,
          create_draft: true,
        },
        token,
      );
      router.replace(
        `/studio/daily-discovery/special/${response.placement.id}?language=${language}`,
      );
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  };

  const onSavePlacement = async () => {
    if (placementId == null || !canEditDailyDiscovery(access)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const response = await updateDailyDiscoverySpecial(
        placementId,
        { language, placement_date: placementDate, label },
        token,
      );
      setPlacement(response.placement);
      setAccess(response.access);
      setNotice(t('specialSaved'));
      const previewResponse = await previewDailyDiscoverySpecial(placementId, { language }, token);
      setPreview(previewResponse);
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  };

  const onCreateDraft = async () => {
    if (!placement || !canEditDailyDiscovery(access)) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoveryDraft(
        {
          language,
          discovery_pk: placement.discovery.discovery_pk,
          from_version_id: placement.published_version?.version_id,
        },
        token,
      );
      applyVersion(response.version);
      setAccess(response.access);
      setNotice(t('draftCreated'));
      await load();
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  };

  const onSaveDraft = async () => {
    if (editingVersionId == null || !canEditDailyDiscovery(access)) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await saveDailyDiscoveryDraft(
        editingVersionId,
        buildSaveDraftBody(form, draftRevision),
        token,
      );
      applyVersion(response.version);
      setAccess(response.access);
      setNotice(t('draftSaved'));
      await load();
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      setError(failure.detail);
      if (failure.problems.length) setProblems(failure.problems);
    } finally {
      setBusy(false);
    }
  };

  const onPublishContent = async () => {
    if (editingVersionId == null || !canPublish) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      let versionId = editingVersionId;
      let revision = draftRevision;
      if (canEditDailyDiscovery(access)) {
        const saved = await saveDailyDiscoveryDraft(
          editingVersionId,
          buildSaveDraftBody(form, draftRevision),
          token,
        );
        applyVersion(saved.version);
        versionId = saved.version.version_id;
        revision = saved.version.draft_revision;
      }
      const published = await publishDailyDiscoveryVersion(
        versionId,
        { expected_revision: revision },
        token,
      );
      applyVersion(published.version);
      setAccess(published.access);
      setNotice(t('contentPublished'));
      await load();
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      setError(failure.detail);
      if (failure.problems.length) setProblems(failure.problems);
    } finally {
      setBusy(false);
    }
  };

  const onActivate = async () => {
    if (placementId == null || !canPublish) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await activateDailyDiscoverySpecial(placementId, token);
      setPlacement(response.placement);
      setAccess(response.access);
      setNotice(t('placementActivated'));
      const previewResponse = await previewDailyDiscoverySpecial(placementId, { language }, token);
      setPreview(previewResponse);
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  };

  const onCancelPlacement = async () => {
    if (placementId == null || !canPublish) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await cancelDailyDiscoverySpecial(placementId, token);
      setPlacement(response.placement);
      setAccess(response.access);
      setNotice(t('placementCancelled'));
      const previewResponse = await previewDailyDiscoverySpecial(placementId, { language }, token);
      setPreview(previewResponse);
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <p className="studio-session-list__status">{t('loadingSpecial')}</p>
        </div>
      </main>
    );
  }

  const contentNeedsPublish = placement != null && placement.published_version == null;
  const placementNeedsActivate = placement != null && placement.status !== 'active';

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dd-day">
        <Link href="/studio/daily-discovery/special" className="studio-form-page__back">
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToSpecialList')}
        </Link>

        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">
                {isNew
                  ? t('createSpecial')
                  : label.trim() || placementDate || t('editSpecial')}
              </h1>
              {placement ? (
                <span className={`studio-dd-badge studio-dd-badge--${placement.status}`}>
                  {t(`specialStatus.${placement.status}`)}
                </span>
              ) : null}
            </div>
            <p className="studio-dd-page-header__lede">{t('specialCreateLede')}</p>
          </div>
          {!isNew ? (
            <label className="studio-form__field studio-dd-toolbar__field">
              <span>{t('contentLanguage')}</span>
              <select
                value={language}
                onChange={(event) => {
                  const next = event.target.value as DailyDiscoveryLanguage;
                  setLanguage(next);
                  if (placementId != null) {
                    router.replace(
                      `/studio/daily-discovery/special/${placementId}?language=${next}`,
                      { scroll: false },
                    );
                  }
                }}
              >
                <option value="he">{t('language.he')}</option>
                <option value="en">{t('language.en')}</option>
              </select>
            </label>
          ) : null}
        </header>

        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="studio-dd-notice" role="status">
            {notice}
          </p>
        ) : null}

        <section className="studio-dd-special-meta">
          <label className="studio-form__field">
            <span>{t('specialDate')}</span>
            <input
              type="date"
              value={placementDate}
              disabled={!canEditEffective || busy}
              onChange={(event) => setPlacementDate(event.target.value)}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('specialLabel')}</span>
            <input
              value={label}
              disabled={!canEditEffective || busy}
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          {isNew ? (
            canEditEffective ? (
              <button
                type="button"
                className="studio-form-page__primary"
                disabled={busy}
                onClick={() => void onCreate()}
              >
                {busy ? t('creating') : t('createSpecial')}
              </button>
            ) : (
              <p className="studio-dd-day__hint">{t('editOnlyHint')}</p>
            )
          ) : canEditDailyDiscovery(access) ? (
            <button
              type="button"
              className="studio-form-page__secondary"
              disabled={busy}
              onClick={() => void onSavePlacement()}
            >
              {busy ? t('saving') : t('saveSpecialMeta')}
            </button>
          ) : null}
        </section>

        {placement ? (
          <>
            <div className="studio-dd-state-cards">
              <div className="studio-dd-state-card">
                <p className="studio-dd-state-card__label">{t('contentState')}</p>
                <p className="studio-dd-state-card__value">
                  {placement.published_version
                    ? t('usersSeePublished', {
                        version: placement.published_version.version_number,
                      })
                    : t('contentNeedsPublish')}
                </p>
                {placement.draft_version ? (
                  <p className="studio-dd-state-card__meta">
                    {t('editingDraft', { version: placement.draft_version.version_number })}
                  </p>
                ) : null}
              </div>
              <div className="studio-dd-state-card">
                <p className="studio-dd-state-card__label">{t('placementState')}</p>
                <p className="studio-dd-state-card__value">
                  {t(`specialStatus.${placement.status}`)}
                </p>
                <p className="studio-dd-state-card__meta">
                  {placementNeedsActivate
                    ? t('placementNeedsActivate')
                    : contentNeedsPublish
                      ? t('contentNeedsPublish')
                      : t('specialStatus.active')}
                </p>
              </div>
            </div>

            <div className="studio-dd-actions" role="toolbar" aria-label={t('actionsLabel')}>
              {canEditDailyDiscovery(access) && !placement.draft_version ? (
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  disabled={busy}
                  onClick={() => void onCreateDraft()}
                >
                  {t('createDraftFromPublished')}
                </button>
              ) : null}
              {canEditDailyDiscovery(access) && placement.draft_version ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={busy || editingVersionId == null}
                  onClick={() => void onSaveDraft()}
                >
                  {t('saveDraft')}
                </button>
              ) : null}
              <button
                type="button"
                className="studio-form-page__secondary"
                onClick={() =>
                  document.getElementById('studio-dd-special-preview')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  })
                }
              >
                {t('showPreview')}
              </button>
              {canPublish && placement.draft_version ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={busy || editingVersionId == null}
                  onClick={() => void onPublishContent()}
                >
                  {t('publishContent')}
                </button>
              ) : null}
              {canPublish && placement.status !== 'active' ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={busy}
                  onClick={() => void onActivate()}
                >
                  {t('activatePlacement')}
                </button>
              ) : null}
              {canPublish && placement.status === 'active' ? (
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  disabled={busy}
                  onClick={() => void onCancelPlacement()}
                >
                  {t('cancelPlacement')}
                </button>
              ) : null}
            </div>

            {preview ? (
              <section id="studio-dd-special-preview" className="studio-dd-day__previews">
                <DailyDiscoveryVersionPreview
                  title={t('previewSpecial')}
                  version={preview.special.published_version}
                  emptyLabel={t('previewNoSpecialContent')}
                />
                <DailyDiscoveryVersionPreview
                  title={t('previewAnnual')}
                  version={preview.annual?.version}
                  emptyLabel={t('previewNoAnnual')}
                />
                <div className="studio-dd-preview">
                  <h3 className="studio-dd-preview__heading">{t('previewEffective')}</h3>
                  <p>
                    {preview.effective.available
                      ? t('effectiveSource', {
                          source: preview.effective.source || 'none',
                          wins: preview.effective.wins_as_special
                            ? t('winsSpecial')
                            : t('winsAnnual'),
                        })
                      : t('effectiveUnavailable', {
                          reason: preview.effective.unavailable_reason || 'unknown',
                        })}
                  </p>
                  <DailyDiscoveryVersionPreview version={preview.effective.version} />
                </div>
              </section>
            ) : null}

            <form
              className="studio-dd-day__form"
              onSubmit={(event) => {
                event.preventDefault();
                void onSaveDraft();
              }}
            >
              <fieldset
                className="studio-dd-copy"
                disabled={!canEditDailyDiscovery(access) || !placement.draft_version}
              >
                <legend className="visually-hidden">{t('copyLegend')}</legend>
                <label className="studio-form__field">
                  <span>{t('message')}</span>
                  <textarea
                    rows={5}
                    value={form.message}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, message: event.target.value }))
                    }
                  />
                </label>
                <label className="studio-form__field">
                  <span>{t('question')}</span>
                  <textarea
                    rows={2}
                    value={form.question}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, question: event.target.value }))
                    }
                  />
                </label>
              </fieldset>
              <div className="studio-dd-options">
                {form.options.map((option, index) => {
                  const optionIndex = index as 0 | 1;
                  return (
                    <section key={option.position} className="studio-dd-option">
                      <h2 className="studio-dd-option__title">
                        {t('optionHeading', { position: option.position })}
                      </h2>
                      <div className="studio-dd-option__user">
                        <p className="studio-dd-option__section-label">{t('optionUserSees')}</p>
                        <label className="studio-form__field">
                          <span>{t('optionLabel')}</span>
                          <input
                            value={option.label}
                            disabled={!canEditDailyDiscovery(access) || !placement.draft_version}
                            onChange={(event) =>
                              updateOption(optionIndex, { label: event.target.value })
                            }
                          />
                        </label>
                        <label className="studio-form__field">
                          <span>{t('optionDescription')}</span>
                          <input
                            value={option.description}
                            disabled={!canEditDailyDiscovery(access) || !placement.draft_version}
                            onChange={(event) =>
                              updateOption(optionIndex, { description: event.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="studio-dd-option__practice">
                        <p className="studio-dd-option__section-label">{t('optionPractice')}</p>
                        <label className="studio-form__field">
                          <span>{t('optionHint')}</span>
                          <input
                            value={option.target_hint}
                            disabled={!canEditDailyDiscovery(access) || !placement.draft_version}
                            onChange={(event) =>
                              updateOption(optionIndex, { target_hint: event.target.value })
                            }
                          />
                        </label>
                        <DailyDiscoveryTargetFields
                          language={language}
                          value={option.target}
                          disabled={!canEditDailyDiscovery(access) || !placement.draft_version}
                          problems={problemsForOptionField(problems, option.position, 'target')}
                          onChange={(target) => updateOption(optionIndex, { target })}
                        />
                      </div>
                    </section>
                  );
                })}
              </div>
            </form>
          </>
        ) : null}
      </div>
    </main>
  );
}
