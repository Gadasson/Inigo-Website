'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  listCreatorUpdateReviews,
  parseCreatorUpdateApiFailure,
} from '@/lib/api/studioCreatorUpdateReview';
import {
  CREATOR_UPDATE_PAGE_SIZE,
  creatorUpdatePendingLiveEdit,
  creatorUpdatePromotionDisplay,
} from '@/lib/studio/creatorUpdate';
import {
  CREATOR_UPDATE_REVIEW_FILTERS,
  creatorUpdateReviewItemHref,
  creatorUpdateReviewListImage,
  creatorUpdateReviewListHasVideo,
  creatorUpdateReviewListTitle,
  creatorUpdateReviewQueueHref,
  creatorUpdateReviewVisibleRows,
  parseCreatorUpdateReviewSearchParams,
  type CreatorUpdateReviewFilter,
  type CreatorUpdateReviewRecord,
} from '@/lib/studio/creatorUpdateReview';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

const FILTER_KEYS = {
  pending_review: 'filterPending',
  changes_requested: 'filterChanges',
  published: 'filterPublished',
  rejected: 'filterRejected',
  withdrawn: 'filterWithdrawn',
  all: 'filterAll',
} as const;

const STATUS_KEYS = {
  draft: 'status_draft',
  pending_review: 'status_pending_review',
  changes_requested: 'status_changes_requested',
  rejected: 'status_rejected',
  published: 'status_published',
  withdrawn: 'status_withdrawn',
} as const;

function Thumb({ url, video = false }: { url: string | null; video?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (video) {
    return (
      <span className="studio-update-thumb-video">
        <Thumb url={url} />
        <span className="studio-update-thumb-video__badge" aria-hidden>
          <svg viewBox="0 0 12 12">
            <path d="M4 2.5v7l5.5-3.5L4 2.5Z" fill="currentColor" />
          </svg>
        </span>
      </span>
    );
  }
  if (!url || failed) {
    return (
      <span className="studio-update-thumb studio-update-thumb--empty" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M4 15c3-5 5-5 8 0s5 5 8 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="studio-update-thumb"
      src={url}
      alt=""
      width={72}
      height={48}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function statusClass(status: CreatorUpdateReviewRecord['status']): string {
  if (status === 'pending_review') return 'studio-dd-badge studio-dd-badge--draft';
  if (status === 'changes_requested') return 'studio-dd-badge studio-dd-badge--returned';
  if (status === 'rejected') return 'studio-dd-badge studio-dd-badge--rejected';
  if (status === 'published') return 'studio-dd-badge studio-dd-badge--published';
  if (status === 'withdrawn') return 'studio-dd-badge studio-dd-badge--archived';
  return 'studio-dd-badge studio-dd-badge--empty';
}

export default function CreatorUpdateReviewQueue() {
  const t = useTranslations('updatesReview');
  const updatesT = useTranslations('updates');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { getIdToken } = useAuth();
  const query = useMemo(() => parseCreatorUpdateReviewSearchParams(searchParams), [searchParams]);

  const [rows, setRows] = useState<CreatorUpdateReviewRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(query.page);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const page = await listCreatorUpdateReviews(
          token,
          { filter: query.filter, page: query.page, pageSize: CREATOR_UPDATE_PAGE_SIZE },
        );
        if (cancelled) return;
        setRows(page.results);
        setTotal(page.totalCount);
        setHasMore(page.hasMore);
        setCurrentPage(page.currentPage);
      } catch (caught) {
        if (cancelled) return;
        setRows([]);
        setTotal(0);
        setHasMore(false);
        setError(parseCreatorUpdateApiFailure(caught).detail || t('errorGeneric'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, query.filter, query.page, reloadKey, t]);

  const visibleRows = creatorUpdateReviewVisibleRows(rows, query.filter);

  const replaceQuery = (filter: CreatorUpdateReviewFilter, page = 1) => {
    router.replace(creatorUpdateReviewQueueHref({ filter, page }), { scroll: false });
  };

  const statusLabel = (row: CreatorUpdateReviewRecord) => {
    if (creatorUpdatePendingLiveEdit(row)) return updatesT('statusLivePending');
    return updatesT(STATUS_KEYS[row.status]);
  };

  const publicationLabel = (row: CreatorUpdateReviewRecord) => {
    if (row.publiclyAvailable) return t('publicationLive');
    if (row.status === 'withdrawn') return t('publicationWithdrawn');
    if (row.publishedAt) return t('publicationUnavailable');
    return t('publicationNone');
  };

  const promotionLabel = (row: CreatorUpdateReviewRecord) => {
    const display = creatorUpdatePromotionDisplay(row);
    if (display.kind === 'none') return updatesT('promotionNone');
    if (display.kind === 'not_started') return updatesT('promotionNotStarted');
    if (display.kind === 'ended') return updatesT('promotionEnded');
    return updatesT('promotionRemaining', { count: display.days });
  };

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-update-review">
        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <h1 className="studio-dd-page-header__title">{t('queueTitle')}</h1>
            <p className="studio-dd-page-header__lede">{t('queueLede')}</p>
          </div>
          <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('backToStudio')}
          </Link>
        </header>

        <div className="studio-session-filters studio-cr-queue__tabs" role="tablist" aria-label={t('filterAria')}>
          {CREATOR_UPDATE_REVIEW_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={query.filter === option}
              className={`studio-session-filters__btn${
                query.filter === option ? ' studio-session-filters__btn--active' : ''
              }`}
              onClick={() => replaceQuery(option, 1)}
            >
              {t(FILTER_KEYS[option])}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="studio-session-list__status" role="status">
            {t('loading')}
          </p>
        ) : null}

        {!loading && error ? (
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

        {!loading && !error && visibleRows.length === 0 ? (
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">
              {query.filter === 'pending_review' ? t('emptyPendingTitle') : t('emptyFilteredTitle')}
            </p>
            <p className="studio-session-list__empty-text">
              {query.filter === 'pending_review' ? t('emptyPendingBody') : t('emptyFilteredBody')}
            </p>
          </div>
        ) : null}

        {!loading && !error && visibleRows.length > 0 ? (
          <>
            <p className="studio-cr-queue__count" role="status">
              {t('resultCount', { count: total })}
            </p>
            <ul className="studio-cr-queue">
              {visibleRows.map((row) => {
                const identity = row.publisherDisplayName || t('identityUnavailable');
                const date = formatSessionDate(row.updatedAt, locale);
                return (
                  <li key={row.id}>
                    <Link
                      href={creatorUpdateReviewItemHref(row.id, query)}
                      className="studio-cr-queue__row"
                      prefetch={false}
                    >
                      <Thumb url={creatorUpdateReviewListImage(row)} video={creatorUpdateReviewListHasVideo(row)} />
                      <div className="studio-cr-queue__main">
                        <div className="studio-cr-queue__title-row">
                          <p className="studio-cr-queue__title">
                            {creatorUpdateReviewListTitle(row) || updatesT('untitled')}
                          </p>
                          <span className={statusClass(row.status)}>{statusLabel(row)}</span>
                        </div>
                        <p className="studio-cr-queue__meta">
                          {identity}
                          {' · '}
                          {row.kind === 'invitation' ? updatesT('kindInvitation') : updatesT('kindMessage')}
                          {date ? ` · ${date}` : ''}
                        </p>
                      </div>
                      <div className="studio-cr-queue__side">
                        <span className="studio-cr-chip">{publicationLabel(row)}</span>
                        <span className="studio-cr-chip">{promotionLabel(row)}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="studio-updates__pager">
              <button
                type="button"
                className="studio-update-editor__secondary"
                disabled={currentPage <= 1}
                onClick={() => replaceQuery(query.filter, currentPage - 1)}
              >
                {updatesT('pagePrev')}
              </button>
              <button
                type="button"
                className="studio-update-editor__secondary"
                disabled={!hasMore}
                onClick={() => replaceQuery(query.filter, currentPage + 1)}
              >
                {updatesT('pageNext')}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}
