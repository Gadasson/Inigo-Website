'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
import {
  changeDiscoveryLibraryPublication,
  createDiscoveryLibraryEntry,
  fetchDiscoveryLibraryEntry,
  previewDiscoveryLibraryEntry,
  saveDiscoveryLibraryEntry,
  type DiscoveryLibraryChange,
  type DiscoveryLibraryDetail,
  type DiscoveryLibraryPreview,
  type DiscoveryLibraryPublication,
} from '@/lib/api/studioDailyDiscovery';
import {
  canPublishLibraryDraft, libraryDraftFromEntry, libraryEntryFromDraft, libraryFailure, validateLibraryDraft,
} from '@/lib/studio/dailyDiscoveryLibrary';
import { DAILY_DISCOVERY_LIBRARY_HREF } from '@/lib/studio/studioAreas';
import DailyDiscoveryLibraryConfirm from './DailyDiscoveryLibraryConfirm';
import DailyDiscoveryLibraryFields, { LibraryProblems } from './DailyDiscoveryLibraryFields';
import DailyDiscoveryLibraryHistory from './DailyDiscoveryLibraryHistory';
import DailyDiscoveryLibraryPreview from './DailyDiscoveryLibraryPreview';

type Failure = ReturnType<typeof libraryFailure>;
type Confirmation = { change: DiscoveryLibraryChange; source?: DiscoveryLibraryPublication };

export default function DailyDiscoveryLibraryEditor({ id }: { id?: string }) {
  const t = useTranslations('dailyDiscovery.library');
  const dd = useTranslations('dailyDiscovery');
  const format = useFormatter();
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const router = useRouter();
  const [detail, setDetail] = useState<DiscoveryLibraryDetail | null>(null);
  const [draft, setDraft] = useState(() => libraryDraftFromEntry());
  const [baseline, setBaseline] = useState(draft);
  const [loadError, setLoadError] = useState<string>();
  const [reload, setReload] = useState(0);
  const [preview, setPreview] = useState<DiscoveryLibraryPreview | null>(null);
  const [previewError, setPreviewError] = useState<string>();
  const [previewRetry, setPreviewRetry] = useState(0);
  const [failure, setFailure] = useState<Failure>();
  const [saved, setSaved] = useState(false);
  const [operation, setOperation] = useState<DiscoveryLibraryPublication>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const [latest, setLatest] = useState<DiscoveryLibraryDetail>();
  const [reviewError, setReviewError] = useState<string>();
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [attemptedSave, setAttemptedSave] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const access = detail?.access ?? dailyDiscovery;
  const stale = failure?.key === 'conflict' || Boolean(preview && detail && preview.revision > detail.revision);
  const locked = busy || needsRefresh || stale;
  const denied = loadError === 'permissionDenied' || failure?.key === 'permissionDenied';
  const canEdit = access.can_edit && !denied;
  const canPublish = access.can_publish && !denied;
  const publishAllowed = !locked && canPublish && canPublishLibraryDraft(detail, preview, dirty);
  const shownPreview = preview?.revision === detail?.revision ? preview : null;
  const detailId = detail?.discovery_id;
  const revision = detail?.revision;
  const localProblems = validateLibraryDraft(draft);
  const problems = [
    ...(attemptedSave ? localProblems : []),
    ...(failure?.problems ?? []),
    ...(!dirty ? (shownPreview?.problems ?? []) : []),
  ].filter((item, index, all) => all.findIndex((match) => match.field === item.field && match.code === item.code) === index);

  useStudioUnsavedFlag('daily-discovery-library', dirty);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty]);

  useEffect(() => {
    if (!id || detailId === id) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await fetchDiscoveryLibraryEntry(id, await getIdToken(), controller.signal);
        if (controller.signal.aborted) return;
        const value = libraryDraftFromEntry(data.entry);
        setDetail(data);
        setDraft(value);
        setBaseline(value);
        setLoadError(undefined);
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(libraryFailure(error).key);
      }
    })();
    return () => controller.abort();
  }, [id, detailId, getIdToken, reload]);

  useEffect(() => {
    if (!detailId || needsRefresh) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await previewDiscoveryLibraryEntry(detailId, await getIdToken(), controller.signal);
        if (!controller.signal.aborted) {
          setPreview(data);
          setPreviewError(undefined);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setPreview(null);
          setPreviewError(libraryFailure(error).key);
        }
      }
    })();
    return () => controller.abort();
  }, [detailId, revision, getIdToken, previewRetry, needsRefresh]);

  function acceptDetail(data: DiscoveryLibraryDetail, retainLocal = false) {
    const value = libraryDraftFromEntry(data.entry);
    setDetail(data);
    setBaseline(value);
    if (!retainLocal) setDraft(value);
    setFailure(undefined);
    setLatest(undefined);
    setNeedsRefresh(false);
    setAttemptedSave(false);
  }

  async function run(task: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await task();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (!canEdit || locked || (detail?.has_draft && !dirty)) return;
    setAttemptedSave(true);
    if (localProblems.length) {
      setFailure({ key: 'validationError', problems: [] });
      return;
    }
    await run(async () => {
      setFailure(undefined);
      setSaved(false);
      try {
        const token = await getIdToken();
        const entry = libraryEntryFromDraft(draft);
        const data = detail
          ? await saveDiscoveryLibraryEntry(detail.discovery_id, detail.revision, entry, token)
          : await createDiscoveryLibraryEntry(entry, token);
        acceptDetail(data);
        setSaved(true);
        if (!id && mounted.current) router.replace(`${DAILY_DISCOVERY_LIBRARY_HREF}/${encodeURIComponent(data.discovery_id)}`);
      } catch (error) {
        setFailure(libraryFailure(error));
      }
    });
  }

  async function changePublication(change: DiscoveryLibraryChange) {
    if (!detail || !canPublish || locked || (change.kind === 'publish' && !publishAllowed)
      || (change.kind === 'restore' && dirty)) return;
    setConfirmation(undefined);
    await run(async () => {
      setFailure(undefined);
      setSaved(false);
      try {
        const token = await getIdToken();
        const result = await changeDiscoveryLibraryPublication(detail.discovery_id, detail.revision, change, token);
        setOperation(result.publication);
        try {
          const data = await fetchDiscoveryLibraryEntry(detail.discovery_id, token);
          if (dirty && data.revision !== result.revision) {
            setFailure({ key: 'conflict', problems: [] });
            setLatest(data);
          } else {
            acceptDetail(data, dirty);
          }
        } catch (error) {
          setNeedsRefresh(true);
          setReviewError(libraryFailure(error).key);
        }
      } catch (error) {
        const failed = libraryFailure(error);
        setFailure(failed);
        if (failed.key === 'withdrawnError') setNeedsRefresh(true);
        if (change.kind === 'publish' && failed.key === 'validationError') {
          setPreview(null);
          setPreviewRetry((current) => current + 1);
        }
      }
    });
  }

  async function reviewLatest() {
    if (!detail) return;
    await run(async () => {
      setReviewError(undefined);
      try {
        const data = await fetchDiscoveryLibraryEntry(detail.discovery_id, await getIdToken());
        if (dirty && (stale || needsRefresh)) setLatest(data);
        else acceptDetail(data, dirty);
      } catch (error) {
        setReviewError(libraryFailure(error).key);
      }
    });
  }

  function updateDraft(next: typeof draft) {
    setDraft(next);
    setSaved(false);
    if (failure?.key === 'validationError') setFailure(undefined);
  }

  const [effectiveDate, effectivePeriod] = operation?.effective_period_key?.split(':') ?? [];
  const title = id || detail ? (detail?.entry.label || t('untitled')) : t('create');

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dq-editor">
        <Link className="studio-form-page__back" href={DAILY_DISCOVERY_LIBRARY_HREF}
          onNavigate={(event) => { if (dirty && !window.confirm(dd('unsavedLeaveConfirm'))) event.preventDefault(); }}>
          <span className="studio-back-arrow" aria-hidden>←</span> {dd('navLibrary')}
        </Link>
        <header className="studio-dd-page-header">
          <h1 className="studio-dd-page-header__title"><bdi>{title}</bdi></h1>
          {dirty && <span className="studio-dd-badge studio-dd-badge--draft">{dd('unsavedBadge')}</span>}
        </header>

        {id && !detail && (
          loadError ? <div className="studio-dd-empty">
            <p role="alert">{t(loadError)}</p>
            {loadError === 'requestError' && <button type="button" className="studio-form-page__secondary"
              onClick={() => { setLoadError(undefined); setReload(reload + 1); }}>{t('retry')}</button>}
          </div> : <p role="status">{t('loadingEntry')}</p>
        )}
        {!id && !canEdit && <p role="alert">{t('permissionDenied')}</p>}

        {(!id ? canEdit || dirty : detail !== null) && (
          <>
            {detail && !canEdit && !denied && <p>{t('readOnly')}</p>}
            {failure && <div role="alert" className="studio-form__error">
              <p>{t(failure.key)}</p>
              <LibraryProblems problems={failure.problems} />
            </div>}
            {stale && failure?.key !== 'conflict' && <p className="studio-form__error" role="alert">{t('conflict')}</p>}
            {needsRefresh && <p role="status">{t('refreshNeeded')}</p>}
            {reviewError && <p className="studio-form__error" role="alert">{t(reviewError)}</p>}
            {(stale || needsRefresh) && <div>
              <button type="button" className="studio-form-page__secondary" disabled={busy}
                onClick={() => void reviewLatest()}>{t('loadLatest')}</button>
            </div>}
            {latest && (
              <div className="studio-dd-state-card">
                <DailyDiscoveryLibraryPreview draft={libraryDraftFromEntry(latest.entry)}
                  heading={t('latestSavedPreview')} description={t('conflictReviewHint')} />
                <div className="studio-dd-actions">
                  <button type="button" className="studio-form-page__secondary" disabled={busy}
                    onClick={() => acceptDetail(latest, true)}>{t('keepLocal')}</button>
                  <button type="button" className="studio-form-page__secondary" disabled={busy}
                    onClick={() => {
                      if (window.confirm(t('discardConfirm'))) acceptDetail(latest);
                    }}>{t('discardLocal')}</button>
                </div>
              </div>
            )}
            {saved && <p role="status">{t('saved')}</p>}
            {operation && <p role="status">
              {effectiveDate && effectivePeriod
                ? t('operationScheduled', {
                  operation: t(`operations.${operation.kind}`),
                  date: format.dateTime(new Date(`${effectiveDate}T12:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' }),
                  period: t(`periods.${effectivePeriod}`),
                })
                : t('operationImmediate')}
            </p>}

            <form className="studio-dd-library-fields" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <DailyDiscoveryLibraryFields draft={draft} onChange={updateDraft} disabled={!canEdit || busy} problems={problems} />
              {canEdit && (
                <div className="studio-dd-actions">
                  <button type="submit" className="studio-form-page__primary"
                    disabled={locked || Boolean(detail?.has_draft && !dirty)}>
                    {busy ? t('working') : detail && !detail.has_draft ? t('startDraft') : t('save')}
                  </button>
                  <span className="studio-dd-state-card__meta">{t('draftHint')}</span>
                </div>
              )}
            </form>

            <DailyDiscoveryLibraryPreview draft={draft} heading={t('preview')}
              description={t(dirty || !detail ? 'localPreview' : 'savedPreview')} />

            {detail && (
              <>
                <section className="studio-dd-state-card" aria-labelledby="library-publication-heading">
                  <h2 id="library-publication-heading">{t('publicationHeading')}</h2>
                  <p role="status">{t(needsRefresh ? 'refreshNeeded'
                    : previewError ? previewError
                      : !shownPreview ? stale ? 'conflict' : 'checkingPreview'
                        : shownPreview.ready_to_publish ? 'previewReady'
                          : !detail.has_draft ? 'needsDraft' : 'previewIncomplete')}</p>
                  {previewError && !needsRefresh && <div>
                    <button type="button" className="studio-form-page__secondary" onClick={() => {
                      setPreviewError(undefined);
                      setPreviewRetry(previewRetry + 1);
                    }}>{t('retryPreview')}</button>
                  </div>}
                  {shownPreview && shownPreview.problems.length > 0 && (
                    <ul className="studio-dd-library-problems">
                      {shownPreview.problems.map((problem, index) => {
                        const path = problem.field?.replace(/^translations\.(he|en)(?:\.|$)/, '');
                        const language = /^translations\.(he|en)(?:\.|$)/.exec(problem.field ?? '')?.[1];
                        const key = `fields.${path}`;
                        return <li key={index}>
                          {language && <>{dd(`language.${language}`)} · </>}
                          {t.has(key) ? t(key) : t('action')}
                          <LibraryProblems problems={[problem]} />
                        </li>;
                      })}
                    </ul>
                  )}
                  {canPublish && (
                    <>
                      <p>{t('scheduleExplain')}</p>
                      {dirty && <p>{t('saveBeforePublish')}</p>}
                      <div className="studio-dd-actions">
                        <button type="button" className="studio-form-page__primary" disabled={!publishAllowed}
                          onClick={() => setConfirmation({ change: { kind: 'publish' } })}>{t('operationAction.publish')}</button>
                        <button type="button" className="studio-form-page__secondary" disabled={locked}
                          onClick={() => setConfirmation({ change: { kind: 'deactivate' } })}>{t('operationAction.deactivate')}</button>
                        <button type="button" className="studio-form-page__secondary studio-dd-library-danger" disabled={locked}
                          onClick={() => setConfirmation({ change: { kind: 'withdraw', reason: '' } })}>{t('operationAction.withdraw')}</button>
                      </div>
                    </>
                  )}
                </section>
                <DailyDiscoveryLibraryHistory key={detail.revision} id={detail.discovery_id}
                  canPublish={canPublish} disabled={locked || dirty}
                  onRestore={(change, source) => setConfirmation({ change, source })} />
              </>
            )}
          </>
        )}
      </div>
      {confirmation && <DailyDiscoveryLibraryConfirm change={confirmation.change} source={confirmation.source}
        onCancel={() => setConfirmation(undefined)} onConfirm={(change) => void changePublication(change)} />}
    </main>
  );
}
