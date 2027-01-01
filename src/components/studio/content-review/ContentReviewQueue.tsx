'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import LoadingRemoteImage from '@/components/LoadingRemoteImage';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchContentReviewQueue,
  parseContentReviewApiFailure,
  type ContentReviewQueueItem,
} from '@/lib/api/studioContentReview';
import {
  CONTENT_REVIEW_SEARCH_DEBOUNCE_MS,
  contentReviewQueueHref,
  contentReviewPracticeLeadName,
  contentReviewUploaderName,
  flowStateLabelKey,
  formatContentReviewDuration,
  overallReadinessLabelKey,
  parseContentReviewQueueSearchParams,
  safetyStateLabelKey,
  toContentReviewQueueApiParams,
  type ContentReviewQueueFilterState,
} from '@/lib/studio/contentReviewEditor';
import {
  DEFAULT_MANAGEMENT_FILTER,
  MANAGEMENT_PRIMARY_FILTERS,
  assignedLastReviewerLabel,
  managementFilterLabelKey,
  managementStatusPresentation,
  type ManagementFilter,
} from '@/lib/studio/contentReviewLifecycle';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { CONTENT_MANAGEMENT_HREF, contentReviewSessionHref } from '@/lib/studio/studioAreas';

function readinessClass(state: string | null | undefined): string {
  if (state === 'ready') return 'studio-cr-chip studio-cr-chip--ready';
  if (state === 'blocked') return 'studio-cr-chip studio-cr-chip--blocked';
  if (state === 'warning') return 'studio-cr-chip studio-cr-chip--warning';
  return 'studio-cr-chip';
}

function statusClass(status: string): string {
  if (status === 'pending_review' || status === 'in_review' || status === 'requires_attention') {
    return 'studio-dd-badge studio-dd-badge--draft';
  }
  if (status === 'resubmitted') return 'studio-dd-badge studio-dd-badge--resubmitted';
  if (status === 'changes_requested') return 'studio-dd-badge studio-dd-badge--returned';
  if (status === 'rejected') return 'studio-dd-badge studio-dd-badge--rejected';
  if (status === 'live' || status === 'approved' || status === 'published') {
    return 'studio-dd-badge studio-dd-badge--published';
  }
  if (status === 'offline' || status === 'archived' || status === 'unavailable') {
    return 'studio-dd-badge studio-dd-badge--archived';
  }
  return 'studio-dd-badge studio-dd-badge--empty';
}

export default function ContentReviewQueue() {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getIdToken } = useAuth();

  const filters = useMemo(
    () => parseContentReviewQueueSearchParams(searchParams),
    [searchParams],
  );

  const [draftQ, setDraftQ] = useState(filters.q);
  const [draftCreator, setDraftCreator] = useState(filters.creator);
  const [rows, setRows] = useState<ContentReviewQueueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setDraftQ(filters.q);
    setDraftCreator(filters.creator);
  }, [filters.q, filters.creator]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (draftQ === filters.q) return;
      replaceFilters({ ...filters, q: draftQ, page: 1 });
    }, CONTENT_REVIEW_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftQ]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (draftCreator === filters.creator) return;
      replaceFilters({ ...filters, creator: draftCreator, page: 1 });
    }, CONTENT_REVIEW_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftCreator]);

  function replaceFilters(next: ContentReviewQueueFilterState) {
    const href = contentReviewQueueHref(next);
    router.replace(href, { scroll: false });
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setForbidden(false);
      try {
        const token = await getIdToken();
        let data;
        try {
          data = await fetchContentReviewQueue(toContentReviewQueueApiParams(filters), token);
          if (!data.filters.management) {
            data = await fetchContentReviewQueue(
              toContentReviewQueueApiParams(filters, { legacy: true }),
              token,
            );
          }
        } catch (err) {
          const failure = parseContentReviewApiFailure(err);
          if (failure.status === 400 && failure.field === 'management') {
            data = await fetchContentReviewQueue(
              toContentReviewQueueApiParams(filters, { legacy: true }),
              token,
            );
          } else {
            throw err;
          }
        }
        if (cancelled) return;
        setRows(data.results);
        setTotal(data.pagination.total_count);
        setHasNext(data.pagination.has_next);
      } catch (err) {
        if (cancelled) return;
        const failure = parseContentReviewApiFailure(err);
        if (failure.status === 403 || failure.code === 'permission_denied') {
          setForbidden(true);
          setError(failure.detail);
        } else {
          setError(failure.detail);
        }
        setRows([]);
        setTotal(0);
        setHasNext(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filters, getIdToken, reloadKey]);

  const returnTo = useMemo(() => {
    const query = searchParams.toString();
    return query ? `${pathname}?${query}` : pathname;
  }, [pathname, searchParams]);

  const hasActiveFilters =
    Boolean(filters.q) ||
    Boolean(filters.creator) ||
    Boolean(filters.language) ||
    Boolean(filters.task_type) ||
    filters.management !== DEFAULT_MANAGEMENT_FILTER;

  function selectManagement(management: ManagementFilter) {
    replaceFilters({
      ...filters,
      management,
      editorial_status: '',
      review_status: '',
      page: 1,
    });
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page">
        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">{t('queueTitle')}</h1>
            </div>
            <p className="studio-dd-page-header__lede">{t('queueLede')}</p>
          </div>
          <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('backToStudio')}
          </Link>
        </header>

        <div className="studio-session-filters studio-cr-queue__tabs" role="tablist" aria-label={t('queuePrimaryAria')}>
          {MANAGEMENT_PRIMARY_FILTERS.map((management) => {
            const isActive = filters.management === management;
            return (
              <button
                key={management}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`studio-session-filters__btn${
                  isActive ? ' studio-session-filters__btn--active' : ''
                }`}
                onClick={() => selectManagement(management)}
              >
                {t(managementFilterLabelKey(management))}
              </button>
            );
          })}
        </div>

        <section className="studio-cr-filters studio-cr-filters--queue" aria-label={t('filtersAria')}>
          <label className="studio-form__field studio-cr-filters__search">
            <span>{t('filterSearch')}</span>
            <input
              type="search"
              value={draftQ}
              onChange={(event) => setDraftQ(event.target.value)}
              placeholder={t('filterSearchPlaceholder')}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('filterCreator')}</span>
            <input
              type="search"
              value={draftCreator}
              onChange={(event) => setDraftCreator(event.target.value)}
              placeholder={t('filterCreatorPlaceholder')}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('filterLanguage')}</span>
            <select
              value={filters.language}
              onChange={(event) =>
                replaceFilters({ ...filters, language: event.target.value, page: 1 })
              }
            >
              <option value="">{t('filterLanguageAll')}</option>
              <option value="he">{t('languageHe')}</option>
              <option value="en">{t('languageEn')}</option>
            </select>
          </label>
          <label className="studio-form__field">
            <span>{t('mediaReview.taskFilter')}</span>
            <select value={filters.task_type} onChange={(event) => replaceFilters({ ...filters, task_type: event.target.value as ContentReviewQueueFilterState['task_type'], page: 1 })}>
              <option value="">{t('mediaReview.allTasks')}</option>
              <option value="media_replacement">{t('mediaReview.replacement')}</option>
              <option value="restoration">{t('mediaReview.restoration')}</option>
            </select>
          </label>
          <label className="studio-form__field studio-cr-filters__archived">
            <span>{t('queueFilters.archived')}</span>
            <select
              value={filters.management === 'archived' ? 'archived' : ''}
              onChange={(event) =>
                selectManagement(
                  event.target.value === 'archived' ? 'archived' : DEFAULT_MANAGEMENT_FILTER,
                )
              }
            >
              <option value="">{t('queueFilters.archivedOff')}</option>
              <option value="archived">{t('queueFilters.archived')}</option>
            </select>
          </label>
        </section>

        {loading ? (
          <p className="studio-session-list__status" role="status">
            {t('loadingQueue')}
          </p>
        ) : null}

        {!loading && forbidden ? (
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">{t('forbiddenTitle')}</p>
            <p className="studio-session-list__empty-text">{error ?? t('forbiddenBody')}</p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
          </div>
        ) : null}

        {!loading && !forbidden && error ? (
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">{t('errorTitle')}</p>
            <p className="studio-session-list__empty-text">{error}</p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
          </div>
        ) : null}

        {!loading && !forbidden && !error && rows.length === 0 ? (
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">
              {hasActiveFilters ? t('emptyFilteredTitle') : t('emptyTitle')}
            </p>
            <p className="studio-session-list__empty-text">
              {hasActiveFilters ? t('emptyFilteredBody') : t('emptyBody')}
            </p>
            {filters.q && filters.management !== 'published' && filters.management !== 'all' ? (
              <button
                type="button"
                className="studio-form__submit"
                onClick={() => selectManagement('published')}
              >
                {t('searchPublishedCta')}
              </button>
            ) : null}
          </div>
        ) : null}

        {!loading && !forbidden && !error && rows.length > 0 ? (
          <>
            <p className="studio-cr-queue__count" role="status">
              {t('resultCount', { count: total })}
            </p>
            <ul className="studio-cr-queue">
              {rows.map((row) => {
                const thumb = row.thumbnail_display_url || row.thumbnail_url;
                const practiceLead = contentReviewPracticeLeadName({
                  instructor_summary: row.instructor_summary,
                  creator: row.creator,
                });
                const uploadedBy = contentReviewUploaderName({ uploaded_by: row.uploaded_by });
                const duration = formatContentReviewDuration(
                  row.duration_minutes,
                  row.duration_seconds,
                );
                const updated = formatSessionDate(row.updated_at ?? undefined, locale);
                const presentation = managementStatusPresentation({
                  editorialStatus: row.editorial_status,
                  reviewStatus: row.review_status,
                });
                const originalSubmitted = formatSessionDate(
                  row.original_submitted_at ?? undefined,
                  locale,
                );
                const latestSubmitted = formatSessionDate(
                  row.latest_submitted_at ?? undefined,
                  locale,
                );
                const lastReviewer = assignedLastReviewerLabel(row, t('actors.teamFallback'));
                return (
                  <li key={row.id}>
                    <Link
                      href={contentReviewSessionHref(row.id, returnTo)}
                      className="studio-cr-queue__row"
                    >
                      <div className="studio-cr-queue__thumb">
                        {thumb ? (
                          <LoadingRemoteImage
                            src={thumb}
                            alt=""
                            width={72}
                            height={72}
                            className="studio-cr-queue__thumb-img"
                          />
                        ) : (
                          <span className="studio-cr-queue__thumb-empty" aria-hidden />
                        )}
                      </div>
                      <div className="studio-cr-queue__main">
                        <div className="studio-cr-queue__title-row">
                          <h2 className="studio-cr-queue__title">
                            {row.title.trim() || t('untitled')}
                          </h2>
                          <span className={statusClass(presentation.primaryTone)}>
                            {t(presentation.primaryKey as never)}
                          </span>
                        </div>
                        {row.review_tasks.length ? <div className="studio-cr-queue__task-badges">{row.review_tasks.map((task) => <span key={task} className="studio-cr-chip">{t(`mediaReview.tasks.${task}` as never)}{task === 'media_replacement' && row.media_replacement ? ` · ${t(`mediaReview.roles.${row.media_replacement.media_role}` as never)}` : ''}</span>)}</div> : row.review_task_type === 'multiple' ? <span className="studio-cr-chip">{t('mediaReview.multipleTasks')}</span> : null}
                        {presentation.secondaryKey ? (
                          <p className="studio-cr-queue__updated">
                            {t(presentation.secondaryKey as never)}
                          </p>
                        ) : null}
                        <p className="studio-cr-queue__meta">
                          {[
                            practiceLead || null,
                            uploadedBy ? t('uploadedBy', { name: uploadedBy }) : null,
                            duration,
                            row.language === 'he'
                              ? t('languageHe')
                              : row.language === 'en'
                                ? t('languageEn')
                                : row.language,
                            row.primary_category || row.category,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {row.review_round ? (
                          <p className="studio-cr-queue__updated">
                            {t('lifecycle.round', { round: row.review_round })}
                          </p>
                        ) : null}
                        {originalSubmitted ? (
                          <p className="studio-cr-queue__updated">
                            {t('lifecycle.originalSubmitted', { date: originalSubmitted })}
                          </p>
                        ) : null}
                        {latestSubmitted && latestSubmitted !== originalSubmitted ? (
                          <p className="studio-cr-queue__updated">
                            {t('lifecycle.latestSubmitted', { date: latestSubmitted })}
                          </p>
                        ) : null}
                        {lastReviewer ? (
                          <p className="studio-cr-queue__updated">
                            {t('lifecycle.lastReviewedBy', { name: lastReviewer })}
                          </p>
                        ) : null}
                        {updated ? (
                          <p className="studio-cr-queue__updated">
                            {t('lastUpdated', { date: updated })}
                          </p>
                        ) : null}
                      </div>
                      <div className="studio-cr-queue__side">
                        <span className={readinessClass(row.readiness.overall_state)}>
                          {t(overallReadinessLabelKey(row.readiness.overall_state))}
                        </span>
                        <span className="studio-cr-chip">
                          {t(safetyStateLabelKey(row.safety.safety_review_state))}
                        </span>
                        <span className="studio-cr-chip">
                          {t(flowStateLabelKey(row.practice_flow.flow_curation_state))}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="studio-cr-pagination">
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                disabled={filters.page <= 1}
                onClick={() => replaceFilters({ ...filters, page: Math.max(1, filters.page - 1) })}
              >
                {t('prevPage')}
              </button>
              <span className="studio-cr-pagination__label">
                {t('pageLabel', { page: filters.page })}
              </span>
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                disabled={!hasNext}
                onClick={() => replaceFilters({ ...filters, page: filters.page + 1 })}
              >
                {t('nextPage')}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}
