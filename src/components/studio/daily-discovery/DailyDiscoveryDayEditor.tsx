'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  createDailyDiscovery,
  createDailyDiscoveryDraft,
  fetchDailyDiscoveryDay,
  parseDailyDiscoveryApiFailure,
  publishDailyDiscoveryVersion,
  saveDailyDiscoveryDraft,
  type DailyDiscoveryDayDetail,
  type DailyDiscoveryLanguage,
  type DailyDiscoveryPerms,
  type DailyDiscoveryProblem,
  type DailyDiscoveryVersion,
} from '@/lib/api/studioDailyDiscovery';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  buildSaveDraftBody,
  canEditDailyDiscovery,
  canPublishDailyDiscovery,
  formatDiscoveryDayHeading,
  formStateFromVersion,
  problemsForOptionField,
  type DailyDiscoveryFormState,
} from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryTargetFields from './DailyDiscoveryTargetFields';
import DailyDiscoveryVersionPreview from './DailyDiscoveryVersionPreview';

type Props = {
  month: number;
  day: number;
  initialLanguage?: DailyDiscoveryLanguage;
};

export default function DailyDiscoveryDayEditor({ month, day, initialLanguage = 'he' }: Props) {
  const t = useTranslations('dailyDiscovery');
  const { locale } = useStudioLocale();
  const router = useRouter();
  const { getIdToken } = useAuth();
  const [language, setLanguage] = useState<DailyDiscoveryLanguage>(initialLanguage);
  const [detail, setDetail] = useState<DailyDiscoveryDayDetail | null>(null);
  const [access, setAccess] = useState<DailyDiscoveryPerms>({ can_edit: false, can_publish: false });
  const [form, setForm] = useState<DailyDiscoveryFormState>(formStateFromVersion(null));
  const [draftRevision, setDraftRevision] = useState(0);
  const [editingVersionId, setEditingVersionId] = useState<number | null>(null);
  const [problems, setProblems] = useState<DailyDiscoveryProblem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const canEdit = canEditDailyDiscovery(access);
  const canPublish = canPublishDailyDiscovery(access);
  const published = detail?.calendar_entry?.published_version ?? null;
  const draft = detail?.calendar_entry?.draft_version ?? null;
  const discovery = detail?.calendar_entry?.discovery ?? null;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await fetchDailyDiscoveryDay({ month, day, language }, token);
      setDetail(response);
      setAccess(response.access);
      const active = response.calendar_entry?.draft_version ?? response.calendar_entry?.published_version ?? null;
      setForm(formStateFromVersion(active));
      setDraftRevision(active?.draft_revision ?? 0);
      setEditingVersionId(active?.status === 'draft' ? active.version_id : null);
      setProblems(active?.problems ?? []);
    } catch (err) {
      setDetail(null);
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setLoading(false);
    }
  }, [month, day, language, getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyVersion = (version: DailyDiscoveryVersion) => {
    setForm(formStateFromVersion(version));
    setDraftRevision(version.draft_revision);
    setEditingVersionId(version.status === 'draft' ? version.version_id : null);
    setProblems(version.problems ?? []);
  };

  const updateOption = (index: 0 | 1, patch: Partial<DailyDiscoveryFormState['options'][0]>) => {
    setForm((current) => {
      const options = [...current.options] as DailyDiscoveryFormState['options'];
      options[index] = { ...options[index], ...patch };
      return { ...current, options };
    });
  };

  const onCreateDraft = async () => {
    if (!canEdit || !discovery) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoveryDraft(
        {
          language,
          discovery_pk: discovery.discovery_pk,
          from_version_id: published?.version_id,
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
      setCreating(false);
    }
  };

  const onCreateDiscovery = async () => {
    if (!canEdit) return;
    if (!canPublish) {
      setError(t('createNeedsPublishToPlace'));
      return;
    }
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const response = await createDailyDiscovery(
        {
          language,
          label: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          month,
          day,
        },
        token,
      );
      applyVersion(response.version);
      setAccess(response.access);
      setNotice(t('discoveryCreated'));
      await load();
    } catch (err) {
      setError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setCreating(false);
    }
  };

  const onSave = async () => {
    if (!canEdit || editingVersionId == null) return;
    setSaving(true);
    setError(null);
    setNotice(null);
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
      if (failure.code === 'draft_conflict') {
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const onPublish = async () => {
    if (!canPublish || editingVersionId == null) return;
    setPublishing(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      // Save first when editing so publish uses the latest revision.
      if (canEdit) {
        const saved = await saveDailyDiscoveryDraft(
          editingVersionId,
          buildSaveDraftBody(form, draftRevision),
          token,
        );
        applyVersion(saved.version);
        const publishedResponse = await publishDailyDiscoveryVersion(
          saved.version.version_id,
          { expected_revision: saved.version.draft_revision },
          token,
        );
        applyVersion(publishedResponse.version);
        setAccess(publishedResponse.access);
      } else {
        const publishedResponse = await publishDailyDiscoveryVersion(
          editingVersionId,
          { expected_revision: draftRevision },
          token,
        );
        applyVersion(publishedResponse.version);
        setAccess(publishedResponse.access);
      }
      setNotice(t('published'));
      setShowPreview(true);
      await load();
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      setError(failure.detail);
      if (failure.problems.length) setProblems(failure.problems);
    } finally {
      setPublishing(false);
    }
  };

  const liveLabel = useMemo(() => {
    if (published) return t('usersSeePublished', { version: published.version_number });
    return t('usersSeeNone');
  }, [published, t]);

  const editingLabel = useMemo(() => {
    if (draft) return t('editingDraft', { version: draft.version_number });
    if (published) return t('editingPublishedReadOnly', { version: published.version_number });
    return t('editingNone');
  }, [draft, published, t]);

  const dayHeading = formatDiscoveryDayHeading(month, day, locale === 'en' ? 'en' : 'he');
  const statusBadge = draft ? (
    <span className="studio-dd-badge studio-dd-badge--draft">{t('badgeDraft')}</span>
  ) : published ? (
    <span className="studio-dd-badge studio-dd-badge--published">{t('badgePublished')}</span>
  ) : (
    <span className="studio-dd-badge studio-dd-badge--empty">{t('badgeNoLive')}</span>
  );

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <p className="studio-session-list__status">{t('loadingDay')}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dd-day">
        <Link href="/studio/daily-discovery" className="studio-form-page__back">
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToBoard')}
        </Link>

        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">{dayHeading}</h1>
              {statusBadge}
            </div>
            <p className="studio-dd-page-header__lede">
              {discovery?.label || t('dayNoDiscovery')}
            </p>
            <p className="studio-dd-day__status">{liveLabel}</p>
            <p className="studio-dd-day__status">{editingLabel}</p>
          </div>
          <label className="studio-form__field studio-dd-toolbar__field">
            <span>{t('contentLanguage')}</span>
            <select
              value={language}
              onChange={(event) => {
                const next = event.target.value as DailyDiscoveryLanguage;
                setLanguage(next);
                router.replace(
                  `/studio/daily-discovery/days/${month}/${day}?language=${next}`,
                  { scroll: false },
                );
              }}
            >
              <option value="he">{t('language.he')}</option>
              <option value="en">{t('language.en')}</option>
            </select>
          </label>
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

        {!discovery ? (
          <section className="studio-dd-empty">
            <p className="studio-dd-empty__body">{t('dayEmptyBody')}</p>
            {canEdit && canPublish ? (
              <button
                type="button"
                className="studio-form-page__primary"
                disabled={creating}
                onClick={() => void onCreateDiscovery()}
              >
                {creating ? t('creating') : t('createDiscoveryForDay')}
              </button>
            ) : (
              <p>{canEdit ? t('createNeedsPublishToPlace') : t('dayEmptyNeedsEdit')}</p>
            )}
          </section>
        ) : (
          <>
            <div className="studio-dd-actions" role="toolbar" aria-label={t('actionsLabel')}>
              {canEdit && !draft ? (
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  disabled={creating}
                  onClick={() => void onCreateDraft()}
                >
                  {creating ? t('creating') : t('createDraftFromPublished')}
                </button>
              ) : null}
              {canEdit && draft ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={saving || editingVersionId == null}
                  onClick={() => void onSave()}
                >
                  {saving ? t('saving') : t('saveDraft')}
                </button>
              ) : null}
              <button
                type="button"
                className="studio-form-page__secondary"
                onClick={() => setShowPreview((value) => !value)}
              >
                {showPreview ? t('hidePreview') : t('showPreview')}
              </button>
              {canPublish && draft ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={publishing || editingVersionId == null}
                  onClick={() => void onPublish()}
                >
                  {publishing ? t('publishing') : t('publish')}
                </button>
              ) : null}
            </div>

            {showPreview ? (
              <div className="studio-dd-day__previews">
                <DailyDiscoveryVersionPreview
                  title={t('previewLive')}
                  version={published}
                  emptyLabel={t('previewNoLive')}
                />
                <DailyDiscoveryVersionPreview
                  title={t('previewEditing')}
                  version={
                    draft
                      ? {
                          ...draft,
                          title: form.title,
                          message: form.message,
                          question: form.question,
                          options: form.options.map((option, index) => ({
                            option_id: draft.options?.[index]?.option_id || `pos-${option.position}`,
                            position: option.position,
                            label: option.label,
                            description: option.description,
                            target_hint: option.target_hint,
                            target: option.target,
                            fallback: option.fallback,
                            target_problems: [],
                            fallback_problems: [],
                          })),
                        }
                      : published
                  }
                />
              </div>
            ) : null}

            <form
              className="studio-dd-day__form"
              onSubmit={(event) => {
                event.preventDefault();
                void onSave();
              }}
            >
              <fieldset className="studio-dd-copy" disabled={!canEdit || !draft}>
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
                  const targetProblems = problemsForOptionField(problems, option.position, 'target');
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
                            disabled={!canEdit || !draft}
                            onChange={(event) =>
                              updateOption(optionIndex, { label: event.target.value })
                            }
                          />
                        </label>
                        <label className="studio-form__field">
                          <span>{t('optionDescription')}</span>
                          <input
                            value={option.description}
                            disabled={!canEdit || !draft}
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
                            disabled={!canEdit || !draft}
                            onChange={(event) =>
                              updateOption(optionIndex, { target_hint: event.target.value })
                            }
                          />
                        </label>
                        <DailyDiscoveryTargetFields
                          language={language}
                          value={option.target}
                          disabled={!canEdit || !draft}
                          problems={targetProblems}
                          onChange={(target) => updateOption(optionIndex, { target })}
                        />
                      </div>
                    </section>
                  );
                })}
              </div>
            </form>

            {!canEdit && canPublish ? (
              <p className="studio-dd-day__hint">{t('publishOnlyHint')}</p>
            ) : null}
            {canEdit && !canPublish ? (
              <p className="studio-dd-day__hint">{t('editOnlyHint')}</p>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
