'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  listGuidedSessions,
  parseStudioGuidedSessionList,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { listGuidedSessionsForOperator } from '@/lib/api/studioGuidedSessionOnBehalf';
import type { GuidedSessionOnBehalfListScope } from '@/lib/api/studioGuidedSessionOnBehalf';
import { shouldLoadGuidedSessionsWorkspace } from '@/lib/studio/studioAreas';
import {
  canCreateGuidedSessionForSelf,
  defaultLibraryScopeForAccess,
  libraryScopesForAccess,
  ownershipDisplayName,
  shouldShowOnBehalfLibraryFilters,
} from '@/lib/studio/guidedSessionOnBehalf';
import {
  isCurrentGuidedSessionListResponse,
  resolveGuidedSessionLibraryScope,
  shouldShowGuidedSessionsForScope,
} from '@/lib/studio/guidedSessionLibraryScope';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import { creatorNeedsReturnedEdits, creatorSessionEditorialStatus } from '@/lib/studio/creatorEditorial';
import { editorialStatusLabelKey } from '@/lib/studio/contentReviewLifecycle';
import { GUIDED_SESSION_LIBRARY_CHANGED_EVENT } from '@/lib/studio/guidedSessionInstructorReassignment';
import {
  GUIDED_SESSION_STATUS_FILTERS,
  matchesStatusFilter,
  type GuidedSessionStatusFilter,
} from '@/lib/studio/guidedSessionStatus';
import CreatorListToolbar from '@/components/studio/CreatorListToolbar';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';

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
  offline: 'statusOffline',
  archived: 'statusArchived',
} as const;

const LIBRARY_SCOPE_STORAGE_KEY = 'inigo.studio.libraryScope';

function readPersistedLibraryScope(): GuidedSessionOnBehalfListScope | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = sessionStorage.getItem(LIBRARY_SCOPE_STORAGE_KEY);
    if (value === 'mine' || value === 'created_on_behalf' || value === 'platform') return value;
    return null;
  } catch {
    return null;
  }
}

function persistLibraryScope(scope: GuidedSessionOnBehalfListScope) {
  try {
    sessionStorage.setItem(LIBRARY_SCOPE_STORAGE_KEY, scope);
  } catch {
    /* ignore quota / private mode */
  }
}

function matchesLibrarySearch(session: StudioGuidedSession, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const instructor =
    session.ownership?.instructor?.displayName ||
    session.instructor ||
    session.guide?.displayName ||
    '';
  return [session.title, instructor].some((value) => value.toLowerCase().includes(needle));
}

const GUIDED_SESSION_CREATE_HREF = '/studio/guided-sessions/new';

export default function MyGuidedSessions({ active = true }: Props) {
  const { user, getIdToken } = useAuth();
  const { status, enabled, capabilities, guidedSessionOnBehalf } = useStudioAccess();
  const showOwnershipFilters = shouldShowOnBehalfLibraryFilters(guidedSessionOnBehalf);
  const canCreateForSelf = canCreateGuidedSessionForSelf(
    capabilities.guided_sessions,
    guidedSessionOnBehalf,
  );
  const libraryScopes = useMemo(() => libraryScopesForAccess({ canCreateForSelf }), [canCreateForSelf]);
  const defaultLibraryScope = defaultLibraryScopeForAccess({ canCreateForSelf });
  const scopeConfigKey = showOwnershipFilters ? `operator:${libraryScopes.join('|')}` : 'personal';
  const [scopeSelection, setScopeSelection] = useState<{
    configKey: string;
    scope: GuidedSessionOnBehalfListScope;
  } | null>(null);
  const scopeResolved = !showOwnershipFilters || scopeSelection?.configKey === scopeConfigKey;
  const ownershipScope =
    showOwnershipFilters && scopeSelection?.configKey === scopeConfigKey
      ? scopeSelection.scope
      : showOwnershipFilters
        ? defaultLibraryScope
        : 'mine';
  const activeScopeKey = `${user?.uid ?? 'signed-out'}:${showOwnershipFilters ? scopeConfigKey : 'personal'}:${ownershipScope}`;
  const activeScopeKeyRef = useRef(activeScopeKey);
  activeScopeKeyRef.current = activeScopeKey;
  const canLoadSessions =
    status.state === 'connected' &&
    shouldLoadGuidedSessionsWorkspace({ enabled, capabilities, guidedSessionOnBehalf });
  const requestIdRef = useRef(0);
  const locale = useLocale();
  const t = useTranslations('sessions');
  const tReview = useTranslations('contentReview');
  const statusLabel = (session: StudioGuidedSession): string => {
    const phase = studioSessionPhase(session);
    if (phase === 'offline') return t('statusOffline');
    const editorial = creatorSessionEditorialStatus(session);
    if (editorial) return tReview(editorialStatusLabelKey(editorial) as never);
    if (phase === 'unknown') return session.status;
    return t(STATUS_PHASE_KEYS[phase]);
  };
  const [sessions, setSessions] = useState<StudioGuidedSession[]>([]);
  const [sessionsScopeKey, setSessionsScopeKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<GuidedSessionStatusFilter>('all');
  const [query, setQuery] = useState('');
  const loadSessions = useCallback(async () => {
    if (!user || !canLoadSessions || !scopeResolved) return;

    const requestId = ++requestIdRef.current;
    const requestScopeKey = activeScopeKey;

    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken();
      const data = showOwnershipFilters
        ? parseStudioGuidedSessionList(
            await listGuidedSessionsForOperator(guidedSessionOnBehalf, token, ownershipScope),
          ).sort((a, b) => {
            const aTime = Date.parse(a.updated_at ?? a.created_at ?? '') || 0;
            const bTime = Date.parse(b.updated_at ?? b.created_at ?? '') || 0;
            return bTime - aTime;
          })
        : await listGuidedSessions(token);
      if (!isCurrentGuidedSessionListResponse({
        requestId,
        latestRequestId: requestIdRef.current,
        requestScopeKey,
        activeScopeKey: activeScopeKeyRef.current,
      })) return;
      setSessions(data);
      setSessionsScopeKey(requestScopeKey);
    } catch (err) {
      if (!isCurrentGuidedSessionListResponse({
        requestId,
        latestRequestId: requestIdRef.current,
        requestScopeKey,
        activeScopeKey: activeScopeKeyRef.current,
      })) return;
      setError(parseStudioApiError(err));
    } finally {
      if (isCurrentGuidedSessionListResponse({
        requestId,
        latestRequestId: requestIdRef.current,
        requestScopeKey,
        activeScopeKey: activeScopeKeyRef.current,
      })) setLoading(false);
    }
  }, [user, canLoadSessions, scopeResolved, activeScopeKey, getIdToken, guidedSessionOnBehalf, ownershipScope, showOwnershipFilters]);

  useEffect(() => {
    if (canLoadSessions) return;
    setSessions([]);
    setError(null);
    setLoading(false);
  }, [canLoadSessions]);

  useEffect(() => {
    if (!showOwnershipFilters) return;
    setScopeSelection((current) => {
      if (current?.configKey === scopeConfigKey && libraryScopes.includes(current.scope)) return current;
      return {
        configKey: scopeConfigKey,
        scope: resolveGuidedSessionLibraryScope(readPersistedLibraryScope(), libraryScopes, defaultLibraryScope),
      };
    });
  }, [defaultLibraryScope, libraryScopes, scopeConfigKey, showOwnershipFilters]);

  useEffect(() => {
    if (!active || !user || !canLoadSessions || !scopeResolved) return;
    void loadSessions();
    return () => {
      requestIdRef.current += 1;
    };
  }, [active, user, canLoadSessions, scopeResolved, loadSessions]);

  useEffect(() => {
    if (!active || !user || !canLoadSessions || !scopeResolved) return;
    const onLibraryChanged = () => {
      void loadSessions();
    };
    window.addEventListener(GUIDED_SESSION_LIBRARY_CHANGED_EVENT, onLibraryChanged);
    return () => window.removeEventListener(GUIDED_SESSION_LIBRARY_CHANGED_EVENT, onLibraryChanged);
  }, [active, user, canLoadSessions, scopeResolved, loadSessions]);

  const showLoadedScope = shouldShowGuidedSessionsForScope(
    sessionsScopeKey,
    activeScopeKey,
    scopeResolved,
  );
  const visibleSessions = useMemo(
    () => (showLoadedScope ? sessions : []),
    [sessions, showLoadedScope],
  );

  const filteredSessions = useMemo(
    () =>
      visibleSessions.filter(
        (session) =>
          matchesStatusFilter(session.status, filter) && matchesLibrarySearch(session, query),
      ),
    [visibleSessions, filter, query],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<GuidedSessionStatusFilter, number> = {
      all: visibleSessions.length,
      draft: 0,
      published: 0,
      archived: 0,
    };

    for (const session of visibleSessions) {
      if (session.status === 'draft') counts.draft += 1;
      if (session.status === 'available') counts.published += 1;
      if (session.status === 'archived') counts.archived += 1;
    }

    return counts;
  }, [visibleSessions]);

  const isLoading = loading || !scopeResolved;

  if (!canLoadSessions) return null;

  return (
    <section className="studio-workspace__library" aria-labelledby="studio-library-heading">
      <h2 id="studio-library-heading" className="visually-hidden">
        Your guided sessions
      </h2>
      {showOwnershipFilters && scopeResolved ? (
        <div className="studio-session-filters studio-on-behalf-library-filters" role="tablist" aria-label={t('ownershipFilterAria')}>
          {libraryScopes.map((scope) => {
            const isActive = ownershipScope === scope;
            const labelKey =
              scope === 'created_on_behalf' ? 'created_for_others' : scope;
            return (
              <button
                key={scope}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`studio-session-filters__btn${
                  isActive ? ' studio-session-filters__btn--active' : ''
                }`}
                onClick={() => {
                  requestIdRef.current += 1;
                  setLoading(true);
                  setError(null);
                  setScopeSelection({ configKey: scopeConfigKey, scope });
                  persistLibraryScope(scope);
                }}
              >
                {t(`ownershipFilter.${labelKey}`)}
              </button>
            );
          })}
        </div>
      ) : null}
      <label className="studio-form__field studio-library-search">
        <span>{t('librarySearch')}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('librarySearchPlaceholder')}
        />
      </label>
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

      {isLoading ? (
        <p className="studio-session-list__status" role="status">
          {t('loading')}
        </p>
      ) : null}

      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {!isLoading && !error && filteredSessions.length === 0 ? (
        <div className="studio-session-list__empty">
          {visibleSessions.length === 0 ? (
            <>
              <p className="studio-session-list__empty-title">{t('emptyTitle')}</p>
              <p className="studio-session-list__empty-text">
                {showOwnershipFilters && ownershipScope === 'mine'
                  ? t('emptyMineHint')
                  : t('emptyText')}
              </p>
            </>
          ) : (
            <>
              <p className="studio-session-list__empty-title">{t('emptyFilteredTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyFilteredText')}</p>
            </>
          )}
        </div>
      ) : null}

      {!isLoading && !error && filteredSessions.length > 0 ? (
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
                    {showOwnershipFilters ? (
                      <p className="studio-session-item__instructor">
                        {session.ownership?.kind === 'instructor' ? (
                          <GuidedSessionInstructorAvatar
                            name={
                              ownershipDisplayName(
                                session,
                                guidedSessionOnBehalf.platformDisplayName,
                              ) || t('instructorUnknown')
                            }
                            photoUrl={session.ownership.instructor?.photoUrl}
                            size="sm"
                          />
                        ) : null}
                        {ownershipDisplayName(
                          session,
                          guidedSessionOnBehalf.platformDisplayName,
                        ) || t('instructorUnknown')}
                      </p>
                    ) : null}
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
