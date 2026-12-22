'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { GUIDED_SESSIONS_CAPABILITY } from '@/lib/api/studioBootstrap';
import { shouldLoadStudioArea } from '@/lib/studio/studioAreas';
import {
  listGuidedSessions,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import { creatorNeedsReturnedEdits, creatorSessionEditorialStatus } from '@/lib/studio/creatorEditorial';
import { editorialStatusLabelKey } from '@/lib/studio/contentReviewLifecycle';
import {
  GUIDED_SESSION_STATUS_FILTERS,
  matchesStatusFilter,
  type GuidedSessionStatusFilter,
} from '@/lib/studio/guidedSessionStatus';
import CreatorListToolbar from '@/components/studio/CreatorListToolbar';

type Props = {
  /** When false, skip fetching until the tab becomes active. */
  active?: boolean;
};

const FILTER_LABEL_KEYS: Record<GuidedSessionStatusFilter, string> = {
  all: 'filterAll',
  draft: 'filterDrafts',
  published: 'filterPublished',
  archived: 'filterArchived',
};

const STATUS_PHASE_KEYS = {
  draft: 'statusDraft',
  awaiting_approval: 'statusAwaitingApproval',
  live: 'statusLive',
  archived: 'statusArchived',
} as const;

const GUIDED_SESSION_CREATE_HREF = '/studio/guided-sessions/new';

export default function MyGuidedSessions({ active = true }: Props) {
  const { user, getIdToken } = useAuth();
  const { status, enabled, capabilities } = useStudioAccess();
  const canLoadSessions =
    status.state === 'connected' &&
    shouldLoadStudioArea(GUIDED_SESSIONS_CAPABILITY, { enabled, capabilities });
  const canLoadRef = useRef(canLoadSessions);
  canLoadRef.current = canLoadSessions;
  const locale = useLocale();
  const t = useTranslations('sessions');
  const tReview = useTranslations('contentReview');
  const statusLabel = (session: StudioGuidedSession): string => {
    const editorial = creatorSessionEditorialStatus(session);
    if (editorial) return tReview(editorialStatusLabelKey(editorial) as never);
    const phase = studioSessionPhase(session);
    if (phase === 'unknown') return session.status;
    return t(STATUS_PHASE_KEYS[phase]);
  };
  const [sessions, setSessions] = useState<StudioGuidedSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<GuidedSessionStatusFilter>('all');

  const loadSessions = useCallback(async () => {
    if (!user || !canLoadRef.current) return;

    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken();
      const data = await listGuidedSessions(token);
      if (!canLoadRef.current) return;
      setSessions(data);
    } catch (err) {
      if (!canLoadRef.current) return;
      setError(parseStudioApiError(err));
    } finally {
      if (canLoadRef.current) setLoading(false);
    }
  }, [user, getIdToken]);

  useEffect(() => {
    if (canLoadSessions) return;
    setSessions([]);
    setError(null);
    setLoading(false);
  }, [canLoadSessions]);

  useEffect(() => {
    if (!active || !user || !canLoadSessions) return;
    void loadSessions();
  }, [active, user, canLoadSessions, loadSessions]);

  const filteredSessions = useMemo(
    () => sessions.filter((session) => matchesStatusFilter(session.status, filter)),
    [sessions, filter],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<GuidedSessionStatusFilter, number> = {
      all: sessions.length,
      draft: 0,
      published: 0,
      archived: 0,
    };

    for (const session of sessions) {
      if (session.status === 'draft') counts.draft += 1;
      if (session.status === 'available') counts.published += 1;
      if (session.status === 'archived') counts.archived += 1;
    }

    return counts;
  }, [sessions]);

  if (!canLoadSessions) return null;

  return (
    <section className="studio-workspace__library" aria-labelledby="studio-library-heading">
      <h2 id="studio-library-heading" className="visually-hidden">
        Your guided sessions
      </h2>
      <CreatorListToolbar
        createHref={GUIDED_SESSION_CREATE_HREF}
        createLabel={t('create')}
        filterAriaLabel={t('filterAria')}
        activeFilter={filter}
        onFilter={setFilter}
        filters={GUIDED_SESSION_STATUS_FILTERS.map((option) => ({
          id: option.id,
          label: t(FILTER_LABEL_KEYS[option.id]),
          count: filterCounts[option.id],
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

      {!loading && !error && filteredSessions.length === 0 ? (
        <div className="studio-session-list__empty">
          {sessions.length === 0 ? (
            <>
              <p className="studio-session-list__empty-title">{t('emptyTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyText')}</p>
            </>
          ) : (
            <>
              <p className="studio-session-list__empty-title">{t('emptyFilteredTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyFilteredText')}</p>
            </>
          )}
        </div>
      ) : null}

      {!loading && !error && filteredSessions.length > 0 ? (
        <ul className="studio-session-list">
          {filteredSessions.map((session) => {
            const phase = studioSessionPhase(session);
            const editorial = creatorSessionEditorialStatus(session);
            const isDraft = phase === 'draft';
            const needsCorrection = creatorNeedsReturnedEdits(session);
            const formatted = formatSessionDate(session.updated_at ?? session.created_at, locale);
            const timestamp = formatted
              ? session.updated_at
                ? t('updated', { date: formatted })
                : t('created', { date: formatted })
              : null;

            return (
              <li key={session.id}>
                <Link
                  href={`/studio/guided-sessions/${session.id}`}
                  className={`studio-session-item${
                    isDraft ? ' studio-session-item--draft' : ''
                  }`}
                >
                  <div className="studio-session-item__main">
                    <h3 className="studio-session-item__title">{session.title}</h3>
                    <div className="studio-session-item__meta">
                      <span
                        className={`studio-session-item__status studio-session-item__status--${
                          editorial
                            ? editorial.replace(/_/g, '-')
                            : phase === 'unknown'
                              ? session.status
                              : phase.replace('_', '-')
                        }`}
                      >
                        {statusLabel(session)}
                      </span>
                      {timestamp ? (
                        <span className="studio-session-item__date">{timestamp}</span>
                      ) : null}
                    </div>
                    {needsCorrection && session.editorial?.feedback ? (
                      <p className="studio-session-item__feedback">{session.editorial.feedback}</p>
                    ) : null}
                  </div>
                  {isDraft || needsCorrection ? (
                    <span className="studio-session-item__continue">
                      {needsCorrection ? t('updatePractice') : t('continue')}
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
