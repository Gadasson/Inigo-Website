'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { CHALLENGES_CAPABILITY } from '@/lib/api/studioBootstrap';
import { listStudioChallenges, parseChallengeApiFailure, type StudioChallengeSummary } from '@/lib/api/studioChallenges';
import { challengeListTitle } from '@/lib/studio/challengeEditor';
import { shouldLoadStudioArea } from '@/lib/studio/studioAreas';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  CREATOR_LIBRARY_STATUS_FILTERS,
  countCreatorLibraryFilters,
  creatorLibraryListStatus,
  matchesCreatorLibraryFilter,
  type CreatorLibraryStatusFilter,
} from '@/lib/studio/creatorLibraryStatus';
import CreatorListToolbar from '@/components/studio/CreatorListToolbar';

type Props = {
  active?: boolean;
  embedded?: boolean;
};

const FILTER_LABEL_KEYS: Record<CreatorLibraryStatusFilter, string> = {
  all: 'filterAll',
  draft: 'filterDrafts',
  pending_review: 'filterPending',
  approved: 'filterApproved',
  archived: 'filterArchived',
};

export default function MyChallenges({ active = true, embedded = false }: Props) {
  const { user, getIdToken } = useAuth();
  const { status, enabled, capabilities } = useStudioAccess();
  const allowed =
    status.state === 'connected' &&
    shouldLoadStudioArea(CHALLENGES_CAPABILITY, { enabled, capabilities });
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;
  const t = useTranslations('challenges');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const [rows, setRows] = useState<StudioChallengeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CreatorLibraryStatusFilter>('all');

  const load = useCallback(async () => {
    if (!user || !allowedRef.current) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const data = await listStudioChallenges(token);
      if (!allowedRef.current) return;
      setRows(data);
    } catch (err) {
      if (!allowedRef.current) return;
      setError(parseChallengeApiFailure(err).detail);
    } finally {
      if (allowedRef.current) setLoading(false);
    }
  }, [user, getIdToken]);

  useEffect(() => {
    if (!allowed) {
      setRows([]);
      setError(null);
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (!active || !allowed) return;
    void load();
  }, [active, allowed, load]);

  const filterCounts = useMemo(() => countCreatorLibraryFilters(rows), [rows]);
  const filteredRows = useMemo(
    () => rows.filter((row) => matchesCreatorLibraryFilter(row, filter)),
    [rows, filter],
  );

  if (!allowed) return null;

  return (
    <section
      className="studio-workspace__library"
      aria-labelledby={embedded ? undefined : 'studio-challenges-heading'}
      aria-label={embedded ? t('listTitle') : undefined}
    >
      {embedded ? null : (
        <>
          <h1 id="studio-challenges-heading" className="studio-workspace__title">
            {t('listTitle')}
          </h1>
          <p className="studio-workspace__lede">{t('listLede')}</p>
        </>
      )}
      <CreatorListToolbar
        createHref="/studio/challenges/new"
        createLabel={t('create')}
        filterAriaLabel={t('filterAria')}
        activeFilter={filter}
        onFilter={setFilter}
        filters={CREATOR_LIBRARY_STATUS_FILTERS.map((id) => ({
          id,
          label: t(FILTER_LABEL_KEYS[id]),
          count: filterCounts[id],
        }))}
      />

      {loading ? (
        <p className="studio-session-list__status" role="status">
          {t('loading')}
        </p>
      ) : null}
      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}
      {!loading && !error && filteredRows.length === 0 ? (
        <div className="studio-session-list__empty">
          {rows.length === 0 ? (
            <>
              <p className="studio-session-list__empty-title">{t('emptyTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyBody')}</p>
            </>
          ) : (
            <>
              <p className="studio-session-list__empty-title">{t('emptyFilteredTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyFilteredText')}</p>
            </>
          )}
        </div>
      ) : null}
      {!loading && !error && filteredRows.length > 0 ? (
        <ul className="studio-session-list">
          {filteredRows.map((row) => {
            const title = challengeListTitle(row, locale) || t('untitled');
            const statusKey = creatorLibraryListStatus(row);
            const isDraft = statusKey === 'draft';
            const formatted = formatSessionDate(row.updated_at ?? undefined, locale);
            return (
              <li key={row.id}>
                <Link
                  href={`/studio/challenges/${row.id}`}
                  className={`studio-session-item${isDraft ? ' studio-session-item--draft' : ''}`}
                >
                  <div className="studio-session-item__main">
                    <h3 className="studio-session-item__title">{title}</h3>
                    <div className="studio-session-item__meta">
                      <span
                        className={`studio-session-item__status studio-session-item__status--${statusKey.replace('_', '-')}`}
                      >
                        {t(`status.${statusKey}`)}
                      </span>
                      {formatted ? (
                        <span className="studio-session-item__date">{t('updated', { date: formatted })}</span>
                      ) : null}
                    </div>
                  </div>
                  {isDraft ? (
                    <span className="studio-session-item__continue">
                      {t('continue')}
                      <span className="studio-card__cta-arrow" aria-hidden>
                        →
                      </span>
                    </span>
                  ) : (
                    <span className="studio-session-item__open" aria-hidden>
                      →
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
