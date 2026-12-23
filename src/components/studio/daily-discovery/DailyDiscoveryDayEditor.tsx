'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  DAILY_DISCOVERY_LANGUAGES,
  buildSaveDraftBody,
  canEditDailyDiscovery,
  canPublishDailyDiscovery,
  formatDiscoveryDayHeading,
  formStateFromVersion,
  formStatesEqual,
  languageContentStatus,
  problemsForOptionField,
  type DailyDiscoveryFormState,
  type LanguageContentStatus,
} from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryOptionCard from './DailyDiscoveryOptionCard';
import DailyDiscoveryVersionPreview from './DailyDiscoveryVersionPreview';
import DailyDiscoveryAssist from '@/components/studio/assistant/DailyDiscoveryAssist';
import { AssistEntrySlot } from '@/components/studio/assistant/AssistEntrySlot';
import { assistEditorIdentityKey, type DiscoveryDestination } from '@/lib/studio/editorialAssistLifecycle';

type Props = {
  month: number;
  day: number;
  initialLanguage?: DailyDiscoveryLanguage;
};

type LanguagePaneState = {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  notice: string | null;
  detail: DailyDiscoveryDayDetail | null;
  access: DailyDiscoveryPerms;
  form: DailyDiscoveryFormState;
  baseline: DailyDiscoveryFormState;
  draftRevision: number;
  editingVersionId: number | null;
  problems: DailyDiscoveryProblem[];
  showPreview: boolean;
  creating: boolean;
  saving: boolean;
  publishing: boolean;
};

function emptyPane(): LanguagePaneState {
  const form = formStateFromVersion(null);
  return {
    loaded: false,
    loading: false,
    error: null,
    notice: null,
    detail: null,
    access: { can_edit: false, can_publish: false },
    form,
    baseline: form,
    draftRevision: 0,
    editingVersionId: null,
    problems: [],
    showPreview: false,
    creating: false,
    saving: false,
    publishing: false,
  };
}

function paneFromDetail(detail: DailyDiscoveryDayDetail): LanguagePaneState {
  const active =
    detail.calendar_entry?.draft_version ?? detail.calendar_entry?.published_version ?? null;
  const form = formStateFromVersion(active);
  return {
    loaded: true,
    loading: false,
    error: null,
    notice: null,
    detail,
    access: detail.access,
    form,
    baseline: form,
    draftRevision: active?.draft_revision ?? 0,
    editingVersionId: active?.status === 'draft' ? active.version_id : null,
    problems: active?.problems ?? [],
    showPreview: false,
    creating: false,
    saving: false,
    publishing: false,
  };
}

function applyVersionToPane(
  pane: LanguagePaneState,
  version: DailyDiscoveryVersion,
  access?: DailyDiscoveryPerms,
): LanguagePaneState {
  const form = formStateFromVersion(version);
  return {
    ...pane,
    form,
    baseline: form,
    draftRevision: version.draft_revision,
    editingVersionId: version.status === 'draft' ? version.version_id : null,
    problems: version.problems ?? [],
    access: access ?? pane.access,
  };
}

function isPaneDirty(pane: LanguagePaneState): boolean {
  return pane.loaded && !formStatesEqual(pane.form, pane.baseline);
}

export default function DailyDiscoveryDayEditor({ month, day, initialLanguage = 'he' }: Props) {
  const t = useTranslations('dailyDiscovery');
  const { locale } = useStudioLocale();
  const router = useRouter();
  const { getIdToken } = useAuth();
  const [activeLanguage, setActiveLanguage] = useState<DailyDiscoveryLanguage>(initialLanguage);
  const [panes, setPanes] = useState<Record<DailyDiscoveryLanguage, LanguagePaneState>>({
    he: emptyPane(),
    en: emptyPane(),
  });
  const panesRef = useRef(panes);
  panesRef.current = panes;
  const loadGeneration = useRef<Record<DailyDiscoveryLanguage, number>>({ he: 0, en: 0 });

  const updatePane = useCallback(
    (
      language: DailyDiscoveryLanguage,
      updater: (current: LanguagePaneState) => LanguagePaneState,
    ) => {
      setPanes((current) => ({
        ...current,
        [language]: updater(current[language]),
      }));
    },
    [],
  );

  const loadLanguage = useCallback(
    async (
      language: DailyDiscoveryLanguage,
      options?: { mode?: 'skip-if-loaded' | 'soft' | 'force' },
    ) => {
      const mode = options?.mode ?? 'skip-if-loaded';
      const current = panesRef.current[language];
      if (mode === 'skip-if-loaded' && current.loaded && !current.loading) return;

      const generation = (loadGeneration.current[language] += 1);
      updatePane(language, (pane) => ({
        ...pane,
        loading: true,
        error: null,
      }));

      try {
        const token = await getIdToken();
        const response = await fetchDailyDiscoveryDay({ month, day, language }, token);
        if (loadGeneration.current[language] !== generation) return;

        setPanes((currentPanes) => {
          const existing = currentPanes[language];
          // Late or soft responses must not wipe unsaved edits for this language.
          if (mode !== 'force' && existing.loaded && isPaneDirty(existing)) {
            return {
              ...currentPanes,
              [language]: {
                ...existing,
                loading: false,
                detail: response,
                access: response.access,
              },
            };
          }
          return {
            ...currentPanes,
            [language]: paneFromDetail(response),
          };
        });
      } catch (err) {
        if (loadGeneration.current[language] !== generation) return;
        updatePane(language, (pane) => ({
          ...pane,
          loading: false,
          loaded: pane.loaded,
          error: parseDailyDiscoveryApiFailure(err).detail,
        }));
      }
    },
    [day, getIdToken, month, updatePane],
  );

  useEffect(() => {
    void loadLanguage('he');
    void loadLanguage('en');
  }, [loadLanguage]);

  useEffect(() => {
    setActiveLanguage(initialLanguage);
  }, [initialLanguage]);

  const activePane = panes[activeLanguage];
  const anyDirty = DAILY_DISCOVERY_LANGUAGES.some((language) => isPaneDirty(panes[language]));

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!anyDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  const confirmLeaveIfDirty = () => {
    if (!anyDirty) return true;
    return window.confirm(t('unsavedLeaveConfirm'));
  };

  const selectLanguage = (language: DailyDiscoveryLanguage) => {
    setActiveLanguage(language);
    router.replace(`/studio/daily-discovery/days/${month}/${day}?language=${language}`, {
      scroll: false,
    });
    void loadLanguage(language);
  };

  const updateActiveForm = (updater: (form: DailyDiscoveryFormState) => DailyDiscoveryFormState) => {
    updatePane(activeLanguage, (pane) => ({
      ...pane,
      form: updater(pane.form),
      notice: null,
    }));
  };

  const updateOption = (
    index: 0 | 1,
    patch: Partial<DailyDiscoveryFormState['options'][0]>,
  ) => {
    updateActiveForm((form) => {
      const options = [...form.options] as DailyDiscoveryFormState['options'];
      options[index] = { ...options[index], ...patch };
      return { ...form, options };
    });
  };

  const discovery =
    activePane.detail?.calendar_entry?.discovery ??
    panes.he.detail?.calendar_entry?.discovery ??
    panes.en.detail?.calendar_entry?.discovery ??
    null;
  const published = activePane.detail?.calendar_entry?.published_version ?? null;
  const draft = activePane.detail?.calendar_entry?.draft_version ?? null;
  const canEdit = canEditDailyDiscovery(activePane.access);
  const canPublish = canPublishDailyDiscovery(activePane.access);

  const onCreateDiscovery = async () => {
    if (!canEdit) return;
    if (!canPublish) {
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        error: t('createNeedsPublishToPlace'),
      }));
      return;
    }
    updatePane(activeLanguage, (pane) => ({ ...pane, creating: true, error: null, notice: null }));
    try {
      const token = await getIdToken();
      const response = await createDailyDiscovery(
        {
          language: activeLanguage,
          label: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          month,
          day,
        },
        token,
      );
      updatePane(activeLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        creating: false,
        notice: t('discoveryCreated'),
        loaded: true,
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
      // Soft-refresh the sibling so shared placement appears without wiping edits.
      await loadLanguage(activeLanguage === 'he' ? 'en' : 'he', { mode: 'soft' });
    } catch (err) {
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        creating: false,
        error: parseDailyDiscoveryApiFailure(err).detail,
      }));
    }
  };

  const onCreateDraft = async () => {
    const discoveryPk =
      activePane.detail?.calendar_entry?.discovery?.discovery_pk ?? discovery?.discovery_pk;
    if (!canEdit || discoveryPk == null) return;
    updatePane(activeLanguage, (pane) => ({ ...pane, creating: true, error: null, notice: null }));
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoveryDraft(
        {
          language: activeLanguage,
          discovery_pk: discoveryPk,
          from_version_id: published?.version_id,
        },
        token,
      );
      updatePane(activeLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        creating: false,
        notice: t('draftCreated'),
        loaded: true,
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        creating: false,
        error: parseDailyDiscoveryApiFailure(err).detail,
      }));
    }
  };

  const onSave = async () => {
    if (!canEdit || activePane.editingVersionId == null) return;
    updatePane(activeLanguage, (pane) => ({ ...pane, saving: true, error: null, notice: null }));
    try {
      const token = await getIdToken();
      const response = await saveDailyDiscoveryDraft(
        activePane.editingVersionId,
        buildSaveDraftBody(activePane.form, activePane.draftRevision),
        token,
      );
      updatePane(activeLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        saving: false,
        notice: t('draftSaved'),
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        saving: false,
        error: failure.detail,
        problems: failure.problems.length ? failure.problems : pane.problems,
      }));
      if (failure.code === 'draft_conflict') {
        await loadLanguage(activeLanguage, { mode: 'force' });
      }
    }
  };

  const onPublish = async () => {
    if (!canPublish || activePane.editingVersionId == null) return;
    updatePane(activeLanguage, (pane) => ({
      ...pane,
      publishing: true,
      error: null,
      notice: null,
    }));
    try {
      const token = await getIdToken();
      let versionId = activePane.editingVersionId;
      let revision = activePane.draftRevision;
      if (canEdit) {
        const saved = await saveDailyDiscoveryDraft(
          activePane.editingVersionId,
          buildSaveDraftBody(activePane.form, activePane.draftRevision),
          token,
        );
        updatePane(activeLanguage, (pane) => applyVersionToPane(pane, saved.version, saved.access));
        versionId = saved.version.version_id;
        revision = saved.version.draft_revision;
      }
      const publishedResponse = await publishDailyDiscoveryVersion(
        versionId,
        { expected_revision: revision },
        token,
      );
      updatePane(activeLanguage, (pane) => ({
        ...applyVersionToPane(pane, publishedResponse.version, publishedResponse.access),
        publishing: false,
        notice: t('published'),
        showPreview: true,
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        publishing: false,
        error: failure.detail,
        problems: failure.problems.length ? failure.problems : pane.problems,
      }));
    }
  };

  const dayHeading = formatDiscoveryDayHeading(month, day, locale === 'en' ? 'en' : 'he');
  const languageName = t(`language.${activeLanguage}`);

  const statusLabel = (status: LanguageContentStatus) => {
    switch (status) {
      case 'unassigned':
        return t('rowUnassigned');
      case 'noVersion':
        return t('langStatusNoVersion');
      case 'draft':
        return t('badgeDraft');
      case 'published':
        return t('badgePublished');
      case 'publishedAndDraft':
        return t('langStatusPublishedAndDraft');
      default:
        return status;
    }
  };

  const tabStatus = (language: DailyDiscoveryLanguage): LanguageContentStatus => {
    const pane = panes[language];
    const entry = pane.detail?.calendar_entry;
    if (!entry) {
      if (discovery) return 'noVersion';
      return 'unassigned';
    }
    return languageContentStatus({
      has_calendar_entry: true,
      draft_version: entry.draft_version,
      published_version: entry.published_version,
    });
  };

  const bothLoading = panes.he.loading && !panes.he.loaded && panes.en.loading && !panes.en.loaded;
  if (bothLoading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <p className="studio-session-list__status">{t('loadingDay')}</p>
        </div>
      </main>
    );
  }

  const activeStatus = tabStatus(activeLanguage);
  const needsCreateDiscovery = !discovery;
  const needsCreateLanguageDraft =
    Boolean(discovery) &&
    !draft &&
    (activeStatus === 'noVersion' || activeStatus === 'published' || activeStatus === 'unassigned');

  const otherLanguage: DailyDiscoveryLanguage = activeLanguage === 'he' ? 'en' : 'he';
  const otherPane = panes[otherLanguage];
  const otherEntry = otherPane.detail?.calendar_entry ?? null;
  const otherDraft = otherEntry?.draft_version ?? null;
  const otherPublished = otherEntry?.published_version ?? null;
  const destination: DiscoveryDestination = {
    language: otherLanguage,
    status: !otherPane.loaded
      ? 'unavailable'
      : otherDraft
        ? 'draft'
        : otherPublished
          ? 'published'
          : 'missing',
    canEdit: canEditDailyDiscovery(otherPane.access),
    dirty: isPaneDirty(otherPane),
    form: otherPane.loaded ? otherPane.form : null,
    versionId: otherDraft?.version_id ?? otherPublished?.version_id ?? null,
    revision: otherPane.loaded ? otherPane.draftRevision : null,
  };
  const editorIdentity = `day:${discovery?.discovery_id ?? `${month}-${day}`}:${month}-${day}`;
  const undoIdentity = assistEditorIdentityKey({
    domain: 'daily_discovery',
    recordId: editorIdentity,
    sourceLanguage: 'he',
    destinationLanguage: 'en',
    versionId: `${panes.he.editingVersionId ?? 'none'}:${panes.en.editingVersionId ?? 'none'}`,
    revision: `${panes.he.draftRevision}:${panes.en.draftRevision}`,
  });

  const createDestinationDraft = async () => {
    const discoveryPk = discovery?.discovery_pk;
    if (!canEditDailyDiscovery(panesRef.current[otherLanguage].access) || discoveryPk == null) return false;
    const destinationPane = panesRef.current[otherLanguage];
    const destinationPublished = destinationPane.detail?.calendar_entry?.published_version ?? null;
    if (destinationPane.detail?.calendar_entry?.draft_version) return true;
    updatePane(otherLanguage, (pane) => ({ ...pane, creating: true, error: null, notice: null }));
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoveryDraft(
        {
          language: otherLanguage,
          discovery_pk: discoveryPk,
          from_version_id: destinationPublished?.version_id,
        },
        token,
      );
      updatePane(otherLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        creating: false,
        notice: t('draftCreated'),
        loaded: true,
      }));
      await loadLanguage(otherLanguage, { mode: 'force' });
      return true;
    } catch (err) {
      updatePane(otherLanguage, (pane) => ({
        ...pane,
        creating: false,
        error: parseDailyDiscoveryApiFailure(err).detail,
      }));
      return false;
    }
  };

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dd-day">
    <DailyDiscoveryAssist
      canEdit={canEdit}
      editorWritable={canEdit && Boolean(draft)}
      language={activeLanguage}
      form={activePane.form}
      siblingForm={otherPane.loaded ? otherPane.form : null}
      month={month}
      day={day}
      editorIdentity={editorIdentity}
      undoIdentity={undoIdentity}
      destination={destination}
      applyForm={(next) => updateActiveForm(() => next)}
      applyDestinationForm={(next) =>
        updatePane(otherLanguage, (pane) => {
          if (!pane.detail?.calendar_entry?.draft_version || !canEditDailyDiscovery(pane.access)) return pane;
          return { ...pane, form: next, notice: null };
        })
      }
      onCreateDestinationDraft={createDestinationDraft}
      onSwitchToDestination={() => selectLanguage(otherLanguage)}
    >
        <Link
          href="/studio/daily-discovery"
          className="studio-form-page__back"
          onClick={(event) => {
            if (!confirmLeaveIfDirty()) event.preventDefault();
          }}
        >
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToBoard')}
        </Link>

        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">{dayHeading}</h1>
              {anyDirty ? (
                <span className="studio-dd-badge studio-dd-badge--draft">{t('unsavedBadge')}</span>
              ) : null}
            </div>
            <p className="studio-dd-page-header__lede">
              {discovery?.label || t('dayNoDiscovery')}
            </p>
          </div>
        </header>

        <div className="studio-dd-lang-tabs" role="tablist" aria-label={t('languageTabsLabel')}>
          {DAILY_DISCOVERY_LANGUAGES.map((language) => {
            const selected = language === activeLanguage;
            const status = tabStatus(language);
            const dirty = isPaneDirty(panes[language]);
            const practiceMissing = panes[language].problems.some(
              (problem) => problem.code === 'target_missing',
            );

            return (
              <button
                key={language}
                type="button"
                role="tab"
                id={`studio-dd-tab-${language}`}
                aria-selected={selected}
                aria-controls={`studio-dd-panel-${language}`}
                tabIndex={selected ? 0 : -1}
                className={`studio-dd-lang-tabs__tab${selected ? ' studio-dd-lang-tabs__tab--active' : ''}`}
                onClick={() => selectLanguage(language)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                  event.preventDefault();
                  const index = DAILY_DISCOVERY_LANGUAGES.indexOf(language);
                  const delta =
                    event.key === 'ArrowRight'
                      ? locale === 'he'
                        ? -1
                        : 1
                      : locale === 'he'
                        ? 1
                        : -1;
                  const next =
                    DAILY_DISCOVERY_LANGUAGES[
                      (index + delta + DAILY_DISCOVERY_LANGUAGES.length) %
                        DAILY_DISCOVERY_LANGUAGES.length
                    ];
                  selectLanguage(next);
                }}
              >
                <span className="studio-dd-lang-tabs__name">{t(`language.${language}`)}</span>
                <span className="studio-dd-lang-tabs__status">
                  {statusLabel(status)}
                  {dirty ? ` · ${t('unsavedBadge')}` : ''}
                  {practiceMissing ? ` · ${t('rowNeedsPractice')}` : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`studio-dd-panel-${activeLanguage}`}
          aria-labelledby={`studio-dd-tab-${activeLanguage}`}
          lang={activeLanguage}
          dir={activeLanguage === 'he' ? 'rtl' : 'ltr'}
          className="studio-dd-lang-panel"
        >
          {activePane.loading && !activePane.loaded ? (
            <p className="studio-session-list__status">{t('loadingDay')}</p>
          ) : null}

          {activePane.error ? (
            <p className="studio-form__error" role="alert">
              {activePane.error}
            </p>
          ) : null}
          {activePane.notice ? (
            <p className="studio-dd-notice" role="status">
              {activePane.notice}
            </p>
          ) : null}

          {needsCreateDiscovery ? (
            <section className="studio-dd-empty">
              <p className="studio-dd-empty__body">{t('dayEmptyBody')}</p>
              {canEdit && canPublish ? (
                <button
                  type="button"
                  className="studio-form-page__primary"
                  disabled={activePane.creating}
                  onClick={() => void onCreateDiscovery()}
                >
                  {activePane.creating ? t('creating') : t('createDiscoveryForDay')}
                </button>
              ) : (
                <p>{canEdit ? t('createNeedsPublishToPlace') : t('dayEmptyNeedsEdit')}</p>
              )}
            </section>
          ) : (
            <>
              <p className="studio-dd-day__status">
                {published
                  ? t('usersSeePublished', { version: published.version_number })
                  : t('usersSeeNone')}
              </p>
              <p className="studio-dd-day__status">
                {draft
                  ? t('editingDraft', { version: draft.version_number })
                  : published
                    ? t('editingPublishedReadOnly', { version: published.version_number })
                    : t('editingNone')}
              </p>

              <div className="studio-dd-actions" role="toolbar" aria-label={t('actionsLabel')}>
                <AssistEntrySlot />
                {canEdit && needsCreateLanguageDraft ? (
                  <button
                    type="button"
                    className="studio-form-page__secondary"
                    disabled={activePane.creating}
                    onClick={() => void onCreateDraft()}
                  >
                    {activePane.creating
                      ? t('creating')
                      : published
                        ? t('createDraftFromPublished')
                        : t('createDraftForLanguage', { language: languageName })}
                  </button>
                ) : null}
                {canEdit && draft ? (
                  <button
                    type="button"
                    className="studio-form-page__primary"
                    disabled={activePane.saving || activePane.editingVersionId == null}
                    onClick={() => void onSave()}
                  >
                    {activePane.saving
                      ? t('saving')
                      : t('saveDraftInLanguage', { language: languageName })}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  onClick={() =>
                    updatePane(activeLanguage, (pane) => ({
                      ...pane,
                      showPreview: !pane.showPreview,
                    }))
                  }
                >
                  {activePane.showPreview ? t('hidePreview') : t('showPreview')}
                </button>
                {canPublish && draft ? (
                  <button
                    type="button"
                    className="studio-form-page__primary"
                    disabled={activePane.publishing || activePane.editingVersionId == null}
                    onClick={() => void onPublish()}
                  >
                    {activePane.publishing
                      ? t('publishing')
                      : t('publishInLanguage', { language: languageName })}
                  </button>
                ) : null}
              </div>

              {activePane.showPreview ? (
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
                            title: activePane.form.title,
                            message: activePane.form.message,
                            question: activePane.form.question,
                            options: activePane.form.options.map((option, index) => ({
                              option_id:
                                draft.options?.[index]?.option_id || `pos-${option.position}`,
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

              {draft || published ? (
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
                        value={activePane.form.message}
                        onChange={(event) =>
                          updateActiveForm((form) => ({
                            ...form,
                            message: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="studio-form__field">
                      <span>{t('question')}</span>
                      <textarea
                        rows={2}
                        value={activePane.form.question}
                        onChange={(event) =>
                          updateActiveForm((form) => ({
                            ...form,
                            question: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </fieldset>

                  <div className="studio-dd-options">
                    {activePane.form.options.map((option, index) => {
                      const optionIndex = index as 0 | 1;
                      return (
                        <DailyDiscoveryOptionCard
                          key={option.position}
                          option={option}
                          language={activeLanguage}
                          disabled={!canEdit || !draft}
                          problems={problemsForOptionField(
                            activePane.problems,
                            option.position,
                            'target',
                          )}
                          onChange={(patch) => updateOption(optionIndex, patch)}
                        />
                      );
                    })}
                  </div>
                </form>
              ) : null}

              {!canEdit && canPublish ? (
                <p className="studio-dd-day__hint">{t('publishOnlyHint')}</p>
              ) : null}
              {canEdit && !canPublish ? (
                <p className="studio-dd-day__hint">{t('editOnlyHint')}</p>
              ) : null}
            </>
          )}
        </div>
    </DailyDiscoveryAssist>
      </div>
    </main>
  );
}
