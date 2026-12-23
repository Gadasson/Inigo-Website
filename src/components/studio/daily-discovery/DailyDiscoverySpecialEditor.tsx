'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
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
  DAILY_DISCOVERY_LANGUAGES,
  buildSaveDraftBody,
  canEditDailyDiscovery,
  canPublishDailyDiscovery,
  formStateFromVersion,
  formStatesEqual,
  problemsForOptionField,
  specialLanguageContentStatus,
  type DailyDiscoveryFormState,
  type LanguageContentStatus,
} from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryOptionCard from './DailyDiscoveryOptionCard';
import DailyDiscoveryVersionPreview from './DailyDiscoveryVersionPreview';
import DailyDiscoveryAssist from '@/components/studio/assistant/DailyDiscoveryAssist';
import { AssistEntrySlot } from '@/components/studio/assistant/AssistEntrySlot';
import { assistEditorIdentityKey, type DiscoveryDestination } from '@/lib/studio/editorialAssistLifecycle';

type Props = {
  placementId?: number;
  initialLanguage?: DailyDiscoveryLanguage;
};

type LanguagePaneState = {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  notice: string | null;
  placement: DailyDiscoverySpecialPlacement | null;
  preview: DailyDiscoverySpecialPreview | null;
  access: DailyDiscoveryPerms;
  form: DailyDiscoveryFormState;
  baseline: DailyDiscoveryFormState;
  draftRevision: number;
  editingVersionId: number | null;
  problems: DailyDiscoveryProblem[];
  showPreview: boolean;
  busy: boolean;
};

function emptyPane(access: DailyDiscoveryPerms): LanguagePaneState {
  const form = formStateFromVersion(null);
  return {
    loaded: false,
    loading: false,
    error: null,
    notice: null,
    placement: null,
    preview: null,
    access,
    form,
    baseline: form,
    draftRevision: 0,
    editingVersionId: null,
    problems: [],
    showPreview: false,
    busy: false,
  };
}

function paneFromDetail(
  placement: DailyDiscoverySpecialPlacement,
  access: DailyDiscoveryPerms,
  preview: DailyDiscoverySpecialPreview | null,
): LanguagePaneState {
  const active = placement.draft_version ?? placement.published_version ?? null;
  const form = formStateFromVersion(active);
  return {
    loaded: true,
    loading: false,
    error: null,
    notice: null,
    placement,
    preview,
    access,
    form,
    baseline: form,
    draftRevision: active?.draft_revision ?? 0,
    editingVersionId: active?.status === 'draft' ? active.version_id : null,
    problems: active?.problems ?? [],
    showPreview: false,
    busy: false,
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

export default function DailyDiscoverySpecialEditor({
  placementId,
  initialLanguage = 'he',
}: Props) {
  const t = useTranslations('dailyDiscovery');
  const { locale } = useStudioLocale();
  const router = useRouter();
  const { getIdToken } = useAuth();
  const { dailyDiscovery: bootstrapAccess } = useStudioAccess();
  const isNew = placementId == null;

  const [activeLanguage, setActiveLanguage] = useState<DailyDiscoveryLanguage>(initialLanguage);
  const [placementDate, setPlacementDate] = useState('');
  const [label, setLabel] = useState('');
  const [sharedBusy, setSharedBusy] = useState(false);
  const [sharedError, setSharedError] = useState<string | null>(null);
  const [sharedNotice, setSharedNotice] = useState<string | null>(null);
  const [panes, setPanes] = useState<Record<DailyDiscoveryLanguage, LanguagePaneState>>({
    he: emptyPane(bootstrapAccess),
    en: emptyPane(bootstrapAccess),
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
      if (placementId == null) return;
      const mode = options?.mode ?? 'skip-if-loaded';
      const current = panesRef.current[language];
      if (mode === 'skip-if-loaded' && current.loaded && !current.loading) return;

      const generation = (loadGeneration.current[language] += 1);
      updatePane(language, (pane) => ({ ...pane, loading: true, error: null }));

      try {
        const token = await getIdToken();
        const [detail, previewResponse] = await Promise.all([
          fetchDailyDiscoverySpecial(placementId, { language }, token),
          previewDailyDiscoverySpecial(placementId, { language }, token),
        ]);
        if (loadGeneration.current[language] !== generation) return;

        setPanes((currentPanes) => {
          const existing = currentPanes[language];
          if (mode !== 'force' && existing.loaded && isPaneDirty(existing)) {
            return {
              ...currentPanes,
              [language]: {
                ...existing,
                loading: false,
                placement: detail.placement,
                preview: previewResponse,
                access: detail.access,
              },
            };
          }
          return {
            ...currentPanes,
            [language]: paneFromDetail(detail.placement, detail.access, previewResponse),
          };
        });

        setPlacementDate(detail.placement.placement_date);
        setLabel(detail.placement.label || '');
      } catch (err) {
        if (loadGeneration.current[language] !== generation) return;
        updatePane(language, (pane) => ({
          ...pane,
          loading: false,
          error: parseDailyDiscoveryApiFailure(err).detail,
        }));
      }
    },
    [getIdToken, placementId, updatePane],
  );

  useEffect(() => {
    if (placementId == null) return;
    void loadLanguage('he');
    void loadLanguage('en');
  }, [loadLanguage, placementId]);

  useEffect(() => {
    setActiveLanguage(initialLanguage);
  }, [initialLanguage]);

  const activePane = panes[activeLanguage];
  const placement =
    activePane.placement ?? panes.he.placement ?? panes.en.placement ?? null;
  const anyDirty =
    DAILY_DISCOVERY_LANGUAGES.some((language) => isPaneDirty(panes[language])) ||
    (placement != null &&
      (placementDate !== (placement.placement_date || '') ||
        label !== (placement.label || '')));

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
    if (placementId != null) {
      router.replace(`/studio/daily-discovery/special/${placementId}?language=${language}`, {
        scroll: false,
      });
      void loadLanguage(language);
    }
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

  const canEditEffective = canEditDailyDiscovery(
    isNew ? bootstrapAccess : activePane.access,
  );
  const canPublish = canPublishDailyDiscovery(isNew ? bootstrapAccess : activePane.access);
  const draft = activePane.placement?.draft_version ?? null;
  const published = activePane.placement?.published_version ?? null;
  const languageName = t(`language.${activeLanguage}`);

  const statusLabel = (status: LanguageContentStatus) => {
    switch (status) {
      case 'noVersion':
        return t('langStatusNoVersion');
      case 'draft':
        return t('badgeDraft');
      case 'published':
        return t('badgePublished');
      case 'publishedAndDraft':
        return t('langStatusPublishedAndDraft');
      default:
        return t('rowUnassigned');
    }
  };

  const tabStatus = (language: DailyDiscoveryLanguage): LanguageContentStatus =>
    specialLanguageContentStatus(panes[language].placement);

  const onCreate = async () => {
    if (!placementDate) {
      setSharedError(t('specialDateRequired'));
      return;
    }
    setSharedBusy(true);
    setSharedError(null);
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoverySpecial(
        {
          placement_date: placementDate,
          label,
          language: activeLanguage,
          create_draft: true,
        },
        token,
      );
      router.replace(
        `/studio/daily-discovery/special/${response.placement.id}?language=${activeLanguage}`,
      );
    } catch (err) {
      setSharedError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setSharedBusy(false);
    }
  };

  const onSavePlacement = async () => {
    if (placementId == null || !canEditEffective) return;
    setSharedBusy(true);
    setSharedError(null);
    setSharedNotice(null);
    try {
      const token = await getIdToken();
      const response = await updateDailyDiscoverySpecial(
        placementId,
        { language: activeLanguage, placement_date: placementDate, label },
        token,
      );
      setPlacementDate(response.placement.placement_date);
      setLabel(response.placement.label || '');
      setSharedNotice(t('specialSaved'));
      await loadLanguage('he', { mode: 'soft' });
      await loadLanguage('en', { mode: 'soft' });
    } catch (err) {
      setSharedError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setSharedBusy(false);
    }
  };

  const onCreateDraft = async () => {
    const discoveryPk = placement?.discovery.discovery_pk;
    if (!canEditEffective || discoveryPk == null) return;
    updatePane(activeLanguage, (pane) => ({
      ...pane,
      busy: true,
      error: null,
      notice: null,
    }));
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
        busy: false,
        notice: t('draftCreated'),
        loaded: true,
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        busy: false,
        error: parseDailyDiscoveryApiFailure(err).detail,
      }));
    }
  };

  const onSaveDraft = async () => {
    if (!canEditEffective || activePane.editingVersionId == null) return;
    updatePane(activeLanguage, (pane) => ({
      ...pane,
      busy: true,
      error: null,
      notice: null,
    }));
    try {
      const token = await getIdToken();
      const response = await saveDailyDiscoveryDraft(
        activePane.editingVersionId,
        buildSaveDraftBody(activePane.form, activePane.draftRevision),
        token,
      );
      updatePane(activeLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        busy: false,
        notice: t('draftSaved'),
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        busy: false,
        error: failure.detail,
        problems: failure.problems.length ? failure.problems : pane.problems,
      }));
    }
  };

  const onPublishContent = async () => {
    if (!canPublish || activePane.editingVersionId == null) return;
    updatePane(activeLanguage, (pane) => ({
      ...pane,
      busy: true,
      error: null,
      notice: null,
    }));
    try {
      const token = await getIdToken();
      let versionId = activePane.editingVersionId;
      let revision = activePane.draftRevision;
      if (canEditEffective) {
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
        busy: false,
        notice: t('contentPublished'),
        showPreview: true,
      }));
      await loadLanguage(activeLanguage, { mode: 'force' });
    } catch (err) {
      const failure = parseDailyDiscoveryApiFailure(err);
      updatePane(activeLanguage, (pane) => ({
        ...pane,
        busy: false,
        error: failure.detail,
        problems: failure.problems.length ? failure.problems : pane.problems,
      }));
    }
  };

  const onActivate = async () => {
    if (placementId == null || !canPublish) return;
    setSharedBusy(true);
    setSharedError(null);
    try {
      const token = await getIdToken();
      await activateDailyDiscoverySpecial(placementId, token);
      setSharedNotice(t('placementActivated'));
      await loadLanguage('he', { mode: 'soft' });
      await loadLanguage('en', { mode: 'soft' });
    } catch (err) {
      setSharedError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setSharedBusy(false);
    }
  };

  const onCancelPlacement = async () => {
    if (placementId == null || !canPublish) return;
    setSharedBusy(true);
    setSharedError(null);
    try {
      const token = await getIdToken();
      await cancelDailyDiscoverySpecial(placementId, token);
      setSharedNotice(t('placementCancelled'));
      await loadLanguage('he', { mode: 'soft' });
      await loadLanguage('en', { mode: 'soft' });
    } catch (err) {
      setSharedError(parseDailyDiscoveryApiFailure(err).detail);
    } finally {
      setSharedBusy(false);
    }
  };

  const bothLoading =
    !isNew &&
    panes.he.loading &&
    !panes.he.loaded &&
    panes.en.loading &&
    !panes.en.loaded;

  if (bothLoading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <p className="studio-session-list__status">{t('loadingSpecial')}</p>
        </div>
      </main>
    );
  }

  const activeStatus = tabStatus(activeLanguage);
  const needsCreateLanguageDraft =
    placement != null &&
    !draft &&
    (activeStatus === 'noVersion' || activeStatus === 'published');
  const preview = activePane.preview;
  const otherLanguage: DailyDiscoveryLanguage = activeLanguage === 'he' ? 'en' : 'he';
  const otherPublished = panes[otherLanguage].placement?.published_version != null;
  const otherPane = panes[otherLanguage];
  const otherDraft = otherPane.placement?.draft_version ?? null;
  const destination: DiscoveryDestination = {
    language: otherLanguage,
    status: isNew || !otherPane.loaded
      ? 'unavailable'
      : otherDraft
        ? 'draft'
        : otherPane.placement?.published_version
          ? 'published'
          : 'missing',
    canEdit: canEditDailyDiscovery(otherPane.access),
    dirty: isPaneDirty(otherPane),
    form: otherPane.loaded ? otherPane.form : null,
    versionId: otherDraft?.version_id ?? otherPane.placement?.published_version?.version_id ?? null,
    revision: otherPane.loaded ? otherPane.draftRevision : null,
  };
  const createDestinationDraft = async () => {
    const discoveryPk = placement?.discovery.discovery_pk;
    const destinationPane = panesRef.current[otherLanguage];
    if (placementId == null || !canEditDailyDiscovery(destinationPane.access) || discoveryPk == null) {
      return false;
    }
    if (destinationPane.placement?.draft_version) return true;
    updatePane(otherLanguage, (pane) => ({ ...pane, busy: true, error: null, notice: null }));
    try {
      const token = await getIdToken();
      const response = await createDailyDiscoveryDraft(
        {
          language: otherLanguage,
          discovery_pk: discoveryPk,
          from_version_id: destinationPane.placement?.published_version?.version_id,
        },
        token,
      );
      updatePane(otherLanguage, (pane) => ({
        ...applyVersionToPane(pane, response.version, response.access),
        busy: false,
        notice: t('draftCreated'),
        loaded: true,
      }));
      await loadLanguage(otherLanguage, { mode: 'force' });
      return true;
    } catch (err) {
      updatePane(otherLanguage, (pane) => ({
        ...pane,
        busy: false,
        error: parseDailyDiscoveryApiFailure(err).detail,
      }));
      return false;
    }
  };

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dd-day">
    <DailyDiscoveryAssist
      canEdit={canEditEffective}
      editorWritable={canEditEffective && Boolean(draft)}
      language={activeLanguage}
      form={activePane.form}
      siblingForm={panes[otherLanguage].loaded ? panes[otherLanguage].form : null}
      placementDate={placementDate}
      editorIdentity={`special:${placementId ?? 'new'}:${placementDate}`}
      undoIdentity={assistEditorIdentityKey({
        domain: 'daily_discovery',
        recordId: `special:${placementId ?? 'new'}`,
        sourceLanguage: 'he',
        destinationLanguage: 'en',
        versionId: `${panes.he.editingVersionId ?? 'none'}:${panes.en.editingVersionId ?? 'none'}`,
        revision: `${panes.he.draftRevision}:${panes.en.draftRevision}`,
      })}
      destination={destination}
      applyForm={(next) => updateActiveForm(() => next)}
      applyDestinationForm={(next) =>
        updatePane(otherLanguage, (pane) => {
          if (!pane.placement?.draft_version || !canEditDailyDiscovery(pane.access)) return pane;
          return { ...pane, form: next, notice: null };
        })
      }
      onCreateDestinationDraft={createDestinationDraft}
      onSwitchToDestination={() => selectLanguage(otherLanguage)}
    >
        <Link
          href="/studio/daily-discovery/special"
          className="studio-form-page__back"
          onClick={(event) => {
            if (!confirmLeaveIfDirty()) event.preventDefault();
          }}
        >
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToSpecialList')}
        </Link>

        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">
                {isNew ? t('createSpecial') : label.trim() || placementDate || t('editSpecial')}
              </h1>
              {placement ? (
                <span className={`studio-dd-badge studio-dd-badge--${placement.status}`}>
                  {t(`specialStatus.${placement.status}`)}
                </span>
              ) : null}
              {anyDirty ? (
                <span className="studio-dd-badge studio-dd-badge--draft">{t('unsavedBadge')}</span>
              ) : null}
            </div>
            <p className="studio-dd-page-header__lede">{t('specialCreateLede')}</p>
          </div>
        </header>

        {sharedError ? (
          <p className="studio-form__error" role="alert">
            {sharedError}
          </p>
        ) : null}
        {sharedNotice ? (
          <p className="studio-dd-notice" role="status">
            {sharedNotice}
          </p>
        ) : null}

        <section className="studio-dd-special-meta">
          <label className="studio-form__field">
            <span>{t('specialDate')}</span>
            <input
              type="date"
              value={placementDate}
              disabled={!canEditEffective || sharedBusy}
              onChange={(event) => setPlacementDate(event.target.value)}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('specialLabel')}</span>
            <input
              value={label}
              disabled={!canEditEffective || sharedBusy}
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          {isNew ? (
            canEditEffective ? (
              <button
                type="button"
                className="studio-form-page__primary"
                disabled={sharedBusy}
                onClick={() => void onCreate()}
              >
                {sharedBusy ? t('creating') : t('createSpecial')}
              </button>
            ) : (
              <p className="studio-dd-day__hint">{t('editOnlyHint')}</p>
            )
          ) : canEditEffective ? (
            <button
              type="button"
              className="studio-form-page__secondary"
              disabled={sharedBusy}
              onClick={() => void onSavePlacement()}
            >
              {sharedBusy ? t('saving') : t('saveSpecialMeta')}
            </button>
          ) : null}
          {!isNew && canPublish && placement?.status !== 'active' ? (
            <button
              type="button"
              className="studio-form-page__primary"
              disabled={sharedBusy}
              onClick={() => void onActivate()}
            >
              {t('activatePlacement')}
            </button>
          ) : null}
          {!isNew && canPublish && placement?.status === 'active' ? (
            <button
              type="button"
              className="studio-form-page__secondary"
              disabled={sharedBusy}
              onClick={() => void onCancelPlacement()}
            >
              {t('cancelPlacement')}
            </button>
          ) : null}
        </section>

        {placement ? (
          <>
            <div className="studio-dd-lang-tabs" role="tablist" aria-label={t('languageTabsLabel')}>
              {DAILY_DISCOVERY_LANGUAGES.map((language) => {
                const selected = language === activeLanguage;
                const status = tabStatus(language);
                const dirty = isPaneDirty(panes[language]);
                return (
                  <button
                    key={language}
                    type="button"
                    role="tab"
                    id={`studio-dd-special-tab-${language}`}
                    aria-selected={selected}
                    aria-controls={`studio-dd-special-panel-${language}`}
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
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`studio-dd-special-panel-${activeLanguage}`}
              aria-labelledby={`studio-dd-special-tab-${activeLanguage}`}
              lang={activeLanguage}
              dir={activeLanguage === 'he' ? 'rtl' : 'ltr'}
              className="studio-dd-lang-panel"
            >
              {activePane.loading && !activePane.loaded ? (
                <p className="studio-session-list__status">{t('loadingSpecial')}</p>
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

              <div className="studio-dd-state-cards">
                <div className="studio-dd-state-card">
                  <p className="studio-dd-state-card__label">{t('contentState')}</p>
                  <p className="studio-dd-state-card__value">
                    {published
                      ? t('usersSeePublished', { version: published.version_number })
                      : t('contentNeedsPublish')}
                  </p>
                  {draft ? (
                    <p className="studio-dd-state-card__meta">
                      {t('editingDraft', { version: draft.version_number })}
                    </p>
                  ) : null}
                </div>
                <div className="studio-dd-state-card">
                  <p className="studio-dd-state-card__label">{t('placementState')}</p>
                  <p className="studio-dd-state-card__value">
                    {t(`specialStatus.${placement.status}`)}
                  </p>
                  <p className="studio-dd-state-card__meta">
                    {placement.status !== 'active'
                      ? t('placementNeedsActivate')
                      : published
                        ? t('specialStatus.active')
                        : t('contentNeedsPublish')}
                  </p>
                </div>
              </div>

              <div className="studio-dd-actions" role="toolbar" aria-label={t('actionsLabel')}>
                <AssistEntrySlot />
                {canEditEffective && needsCreateLanguageDraft ? (
                  <button
                    type="button"
                    className="studio-form-page__secondary"
                    disabled={activePane.busy}
                    onClick={() => void onCreateDraft()}
                  >
                    {activePane.busy
                      ? t('creating')
                      : published
                        ? t('createDraftFromPublished')
                        : t('createDraftForLanguage', { language: languageName })}
                  </button>
                ) : null}
                {canEditEffective && draft ? (
                  <button
                    type="button"
                    className="studio-form-page__primary"
                    disabled={activePane.busy || activePane.editingVersionId == null}
                    onClick={() => void onSaveDraft()}
                  >
                    {activePane.busy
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
                    disabled={activePane.busy || activePane.editingVersionId == null}
                    onClick={() => void onPublishContent()}
                  >
                    {activePane.busy
                      ? t('publishing')
                      : t('publishInLanguage', { language: languageName })}
                  </button>
                ) : null}
              </div>

              {activePane.showPreview && preview ? (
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
                    {placement.status === 'active' && !published ? (
                      <p className="studio-dd-day__hint">
                        {otherPublished
                          ? t('specialPreviewOtherLanguageOnly', {
                              language: t(`language.${otherLanguage}`),
                            })
                          : t('specialPreviewFallsBackAnnual', {
                              language: languageName,
                            })}
                      </p>
                    ) : null}
                    <DailyDiscoveryVersionPreview version={preview.effective.version} />
                  </div>
                </section>
              ) : null}

              {draft || published ? (
                <form
                  className="studio-dd-day__form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void onSaveDraft();
                  }}
                >
                  <fieldset className="studio-dd-copy" disabled={!canEditEffective || !draft}>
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
                          disabled={!canEditEffective || !draft}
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
            </div>
          </>
        ) : null}
    </DailyDiscoveryAssist>
      </div>
    </main>
  );
}
