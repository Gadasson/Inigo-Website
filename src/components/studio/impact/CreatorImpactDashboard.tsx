'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import StudioFieldHint from '@/components/studio/StudioFieldHint';
import { fetchCreatorImpact } from '@/lib/api/studioCreatorImpact';
import { hasCreatorImpactStudioAccess } from '@/lib/api/studioBootstrap';
import { creatorImpactCache } from '@/lib/studio/creatorImpactCache';
import {
  CREATOR_IMPACT_PERIODS,
  DEFAULT_CREATOR_IMPACT_QUERY,
  creatorImpactFollowersVisible,
  creatorImpactInsightKey,
  creatorImpactPracticeInsightAverage,
  creatorImpactQueriesEqual,
  creatorImpactReturningStatementKey,
  creatorImpactSessionCursor,
  creatorImpactSessionTableState,
  formatCreatorImpactAverage,
  formatCreatorImpactCompactDateRange,
  formatCreatorImpactGeneratedAt,
  formatCreatorImpactSessionReturning,
  formatReturningPercentage,
  mergeCreatorImpactSessionPage,
  isCreatorImpactBadRequestError,
  isCreatorImpactDisabledError,
  reportingDateInTimeZone,
  splitPracticeDuration,
  validateCreatorImpactCustomRange,
  type CreatorImpactCustomRangeError,
  type CreatorImpactPayload,
  type CreatorImpactPeriod,
  type CreatorImpactQuery,
  type CreatorImpactSessionItem,
} from '@/lib/studio/creatorImpact';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';

type Props = {
  active?: boolean;
};

const PERIOD_LABEL_KEYS: Record<CreatorImpactPeriod, 'period7d' | 'period30d' | 'period90d'> = {
  '7d': 'period7d',
  '30d': 'period30d',
  '90d': 'period90d',
};

const RANGE_ERROR_KEYS: Record<
  CreatorImpactCustomRangeError,
  'rangeMissing' | 'rangeInvalid' | 'rangeFuture' | 'rangeOrder' | 'rangeTooLong'
> = {
  missing: 'rangeMissing',
  invalid: 'rangeInvalid',
  future: 'rangeFuture',
  order: 'rangeOrder',
  too_long: 'rangeTooLong',
};

function durationLabel(
  t: ReturnType<typeof useTranslations<'impact'>>,
  seconds: number,
): string {
  const parts = splitPracticeDuration(seconds);
  if (parts.zero) return t('durationZero');
  if (parts.lessThanMinute) return t('durationLessThanMinute');
  if (parts.hours > 0 && parts.minutes > 0) {
    return t('durationHoursMinutes', { hours: parts.hours, minutes: parts.minutes });
  }
  if (parts.hours > 0) return t('durationHours', { count: parts.hours });
  return t('durationMinutes', { count: parts.minutes });
}

function CalendarIcon() {
  return (
    <svg className="studio-impact__calendar-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4.5" y="5" width="15" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8 3.5v3M16 3.5v3M4.5 9.5h15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function MetricIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="studio-impact__metric-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      {children}
    </svg>
  );
}

function UniquePractitionersIcon() {
  return (
    <MetricIcon>
      <circle cx="9" cy="8.5" r="2.4" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="15.4" cy="9.2" r="2" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M4.8 18.2c.4-2.6 2.3-4.1 4.3-4.1s3.9 1.5 4.3 4.1M13.4 14.4c1.5.2 2.8 1.3 3.3 3.3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </MetricIcon>
  );
}

function CompletedPracticesIcon() {
  return (
    <MetricIcon>
      <rect x="6" y="4.5" width="12" height="15" rx="2.2" stroke="currentColor" strokeWidth="1.75" />
      <path d="M9 4.5h6v2.2H9z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M9.2 12.4 11 14.2l3.8-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </MetricIcon>
  );
}

function PracticeTimeIcon() {
  return (
    <MetricIcon>
      <circle cx="12" cy="12" r="7.25" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 8.2V12l2.6 1.7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </MetricIcon>
  );
}

function FollowersIcon() {
  return (
    <MetricIcon>
      <circle cx="10" cy="8.4" r="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M5.4 18.2c.5-2.7 2.4-4.2 4.6-4.2s4.1 1.5 4.6 4.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M17.2 8.2v4.2M15.1 10.3h4.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </MetricIcon>
  );
}

function NewFollowersIcon() {
  return (
    <MetricIcon>
      <circle cx="12" cy="8.4" r="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M6.6 18.2c.5-2.7 2.6-4.2 5.4-4.2s4.9 1.5 5.4 4.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </MetricIcon>
  );
}

function InsightIcon() {
  return (
    <svg className="studio-impact__insight-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9.2 18.2h5.6M10 20.2h4M12 4.4a5.4 5.4 0 0 1 3.3 9.7c-.6.5-.9 1.1-.9 1.8H9.6c0-.7-.3-1.3-.9-1.8A5.4 5.4 0 0 1 12 4.4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ReturningLandscape() {
  return (
    <svg
      className="studio-impact__returning-art"
      viewBox="0 0 640 120"
      preserveAspectRatio="xMinYMid slice"
      fill="none"
      aria-hidden
    >
      <path d="M0 86c40-20 78-24 118-14 34 9 58 6 92-8 38-16 74-16 112-2 28 10 62 12 118 2v56H0V86Z" fill="rgba(122, 138, 92, 0.14)" />
      <path d="M0 98c46-18 86-14 124-2 30 10 62 6 98-8 40-16 78-12 118 2 26 9 58 10 100 4v26H0V98Z" fill="rgba(122, 138, 92, 0.2)" />
      <path
        d="M58 16c10 16 12 32 8 50M68 28c12-2 22 5 26 14M62 44c-10 2-18 10-20 18M72 54c10 1 18 8 20 16"
        stroke="rgba(90, 110, 62, 0.34)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <ellipse cx="76" cy="22" rx="8" ry="3.4" transform="rotate(-28 76 22)" fill="rgba(90, 110, 62, 0.2)" />
      <ellipse cx="90" cy="38" rx="8.5" ry="3.4" transform="rotate(18 90 38)" fill="rgba(90, 110, 62, 0.18)" />
      <ellipse cx="48" cy="56" rx="8" ry="3.2" transform="rotate(-40 48 56)" fill="rgba(90, 110, 62, 0.16)" />
      <ellipse cx="86" cy="66" rx="8" ry="3.2" transform="rotate(24 86 66)" fill="rgba(90, 110, 62, 0.16)" />
    </svg>
  );
}

function SessionThumbPlaceholderIcon() {
  return (
    <svg className="studio-impact__session-thumb-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 15c3-5 5-5 8 0s5 5 8 0"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M5 10c2.5-4 4.5-4 7 0s4.5 4 7 0"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SessionThumb({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [url]);
  if (!url || failed) {
    return (
      <span className="studio-impact__session-thumb studio-impact__session-thumb--empty" aria-hidden>
        <SessionThumbPlaceholderIcon />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="studio-impact__session-thumb"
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

function sessionReturningLabel(item: CreatorImpactSessionItem): string {
  return formatCreatorImpactSessionReturning(item.returningPractitionerPercentage);
}

function MetricCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="studio-impact__metric">
      {icon}
      <dt>
        {label}
        {hint}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function CreatorImpactDashboard({ active = true }: Props) {
  const { user, getIdToken } = useAuth();
  const { status, enabled, creatorImpact } = useStudioAccess();
  const locale = useLocale();
  const t = useTranslations('impact');
  const allowed =
    status.state === 'connected' &&
    hasCreatorImpactStudioAccess({ enabled, creatorImpact });
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  const [query, setQuery] = useState<CreatorImpactQuery>(DEFAULT_CREATOR_IMPACT_QUERY);
  const [payload, setPayload] = useState<CreatorImpactPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const loadMoreLock = useRef(false);
  const queryRef = useRef(query);
  queryRef.current = query;
  const userId = user?.uid ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const today = reportingDateInTimeZone(Date.now());

  const load = useCallback(
    async (nextQuery: CreatorImpactQuery, options?: { force?: boolean }) => {
      const accountId = userIdRef.current;
      if (!accountId || !allowedRef.current) return;

      const seq = ++requestSeq.current;
      if (options?.force) {
        creatorImpactCache.clear(accountId);
      } else {
        const cached = creatorImpactCache.read(accountId, nextQuery);
        if (cached) {
          if (seq !== requestSeq.current || !creatorImpactQueriesEqual(queryRef.current, nextQuery)) {
            return;
          }
          setPayload(cached);
          setError(null);
          setUnavailable(false);
          setLoadMoreError(null);
          loadMoreLock.current = false;
          setLoadingMore(false);
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      setError(null);
      setUnavailable(false);
      setLoadMoreError(null);
      loadMoreLock.current = false;
      setLoadingMore(false);

      try {
        const data = await creatorImpactCache.load({
          userId: accountId,
          query: nextQuery,
          fetch: async () => {
            const token = await getIdToken();
            return fetchCreatorImpact(token, nextQuery);
          },
        });
        if (seq !== requestSeq.current) return;
        if (userIdRef.current !== accountId || !creatorImpactQueriesEqual(queryRef.current, nextQuery)) {
          return;
        }
        if (!allowedRef.current) return;
        setPayload(data);
        setRangeError(null);
        if (nextQuery.kind === 'custom') setCustomOpen(false);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        if (userIdRef.current !== accountId || !creatorImpactQueriesEqual(queryRef.current, nextQuery)) {
          return;
        }
        if (isCreatorImpactDisabledError(err)) {
          creatorImpactCache.clear(accountId);
          setPayload(null);
          setUnavailable(true);
          setError(null);
        } else if (isCreatorImpactBadRequestError(err)) {
          setRangeError(t('rangeRejected'));
          setError(null);
        } else {
          creatorImpactCache.clear(accountId);
          setPayload(null);
          setUnavailable(false);
          setError(parseStudioApiError(err));
        }
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [getIdToken, t],
  );

  useEffect(() => {
    creatorImpactCache.isolateAccount(userId);
    requestSeq.current += 1;
    setPayload(null);
    setError(null);
    setUnavailable(false);
    setCustomOpen(false);
    setRangeError(null);
    setLoadMoreError(null);
    setLoadingMore(false);
    loadMoreLock.current = false;
    setLoading(Boolean(userId && allowed));
  }, [userId, allowed]);

  useEffect(() => {
    if (!active || !allowed || !userId) {
      if (!allowed || !userId) {
        creatorImpactCache.clear(userId);
        setPayload(null);
        setLoading(false);
      }
      return;
    }
    void load(query);
  }, [active, allowed, userId, query, load]);

  if (!allowed) return null;

  const practiceVisible =
    payload != null &&
    !payload.practiceMetricsSuppressed &&
    !payload.empty &&
    payload.practice != null;
  const followersVisible = payload != null && creatorImpactFollowersVisible(payload.followers);
  const generatedAt = formatCreatorImpactGeneratedAt(
    payload?.generatedAt,
    locale,
    payload?.reportingTimezone,
  );
  const dateRange = formatCreatorImpactCompactDateRange(payload?.startDate, payload?.endDate, locale);
  const practice = payload?.practice;
  const returningCount = practice?.returningPractitioners ?? 0;
  const uniqueCount = practice?.uniquePractitioners ?? 0;
  const showReturningRate = practiceVisible && uniqueCount > 0;
  const showReturningFeature = showReturningRate && returningCount > 0;
  const showReturningQuiet = showReturningRate && returningCount === 0;
  const percentage = showReturningRate
    ? practice?.returningPractitionerPercentage != null
      ? formatReturningPercentage(practice.returningPractitionerPercentage)
      : returningCount === 0
        ? 0
        : null
    : null;
  const insightAverage = creatorImpactPracticeInsightAverage(payload);
  const insightLabel =
    insightAverage == null ? null : formatCreatorImpactAverage(insightAverage, locale);
  const insightKey =
    insightAverage == null ? null : creatorImpactInsightKey(insightAverage, uniqueCount);
  const returningStatementKey = creatorImpactReturningStatementKey(returningCount, uniqueCount);
  const customSelected = customOpen || query.kind === 'custom';
  const showBody =
    payload != null && !unavailable && !error && (!loading || customOpen);
  const showMetrics = Boolean(showBody && ((practiceVisible && practice) || followersVisible));
  const sessionTableState = creatorImpactSessionTableState(payload);
  const sessionItems = payload?.sessionPerformance?.items ?? [];
  const sessionHasMore = payload?.sessionPerformance?.hasMore === true;

  const loadMoreSessions = async () => {
    const accountId = userIdRef.current;
    const current = payload;
    const last = current?.sessionPerformance?.items.at(-1);
    if (
      !accountId ||
      !allowedRef.current ||
      !current?.sessionPerformance?.hasMore ||
      !last ||
      loadMoreLock.current
    ) {
      return;
    }

    loadMoreLock.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    const seq = requestSeq.current;
    const activeQuery = queryRef.current;

    try {
      const token = await getIdToken();
      const page = await fetchCreatorImpact(token, activeQuery, undefined, {
        sessionCursor: creatorImpactSessionCursor(last),
      });
      if (seq !== requestSeq.current) return;
      if (userIdRef.current !== accountId || !creatorImpactQueriesEqual(queryRef.current, activeQuery)) {
        return;
      }
      if (!allowedRef.current) return;
      setPayload((existing) => {
        if (!existing) return existing;
        const merged = mergeCreatorImpactSessionPage(existing, page);
        creatorImpactCache.write(accountId, activeQuery, merged);
        return merged;
      });
    } catch (err) {
      if (seq !== requestSeq.current) return;
      if (userIdRef.current !== accountId || !creatorImpactQueriesEqual(queryRef.current, activeQuery)) {
        return;
      }
      setLoadMoreError(parseStudioApiError(err) || t('sessionsLoadMoreError'));
    } finally {
      if (seq === requestSeq.current) {
        loadMoreLock.current = false;
        setLoadingMore(false);
      }
    }
  };

  const openCustom = () => {
    setCustomOpen(true);
    setRangeError(null);
    setDraftStart(
      query.kind === 'custom' ? query.startDate : payload?.startDate || today,
    );
    setDraftEnd(query.kind === 'custom' ? query.endDate : payload?.endDate || today);
  };

  const cancelCustom = () => {
    setCustomOpen(false);
    setRangeError(null);
  };

  const applyCustom = () => {
    const issue = validateCreatorImpactCustomRange({
      startDate: draftStart,
      endDate: draftEnd,
      today,
    });
    if (issue) {
      setRangeError(t(RANGE_ERROR_KEYS[issue]));
      return;
    }
    const nextQuery: CreatorImpactQuery = {
      kind: 'custom',
      startDate: draftStart,
      endDate: draftEnd,
    };
    setRangeError(null);
    if (creatorImpactQueriesEqual(query, nextQuery)) {
      setCustomOpen(false);
      return;
    }
    setQuery(nextQuery);
  };

  const selectPreset = (period: CreatorImpactPeriod) => {
    setCustomOpen(false);
    setRangeError(null);
    setQuery({ kind: 'preset', period });
  };

  return (
    <section className="studio-impact" aria-labelledby="studio-impact-heading">
      <h2 id="studio-impact-heading" className="visually-hidden">
        {t('title')}
      </h2>

      <div className="studio-impact__toolbar">
        <div className="studio-session-filters studio-impact__periods" role="tablist" aria-label={t('periodAria')}>
          {CREATOR_IMPACT_PERIODS.map((option) => {
            const isActive = !customSelected && query.kind === 'preset' && query.period === option;
            return (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`studio-session-filters__btn${
                  isActive ? ' studio-session-filters__btn--active' : ''
                }`}
                onClick={() => selectPreset(option)}
              >
                {t(PERIOD_LABEL_KEYS[option])}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={customSelected}
            className={`studio-session-filters__btn${
              customSelected ? ' studio-session-filters__btn--active' : ''
            }`}
            onClick={openCustom}
          >
            <CalendarIcon />
            {t('periodCustom')}
          </button>
        </div>
        {dateRange ? (
          <p className="studio-impact__range" dir="ltr">
            {dateRange}
          </p>
        ) : null}
      </div>

      {customOpen ? (
        <div className="studio-impact__custom">
          <div className="studio-impact__custom-fields">
            <label className="studio-form__field">
              <span>{t('startDate')}</span>
              <input
                type="date"
                dir="ltr"
                value={draftStart}
                max={today}
                onChange={(event) => setDraftStart(event.target.value)}
              />
            </label>
            <label className="studio-form__field">
              <span>{t('endDate')}</span>
              <input
                type="date"
                dir="ltr"
                value={draftEnd}
                max={today}
                onChange={(event) => setDraftEnd(event.target.value)}
              />
            </label>
          </div>
          {rangeError ? (
            <p className="studio-form__error" role="alert">
              {rangeError}
            </p>
          ) : null}
          <div className="studio-impact__custom-actions">
            <button type="button" className="studio-form__submit" onClick={applyCustom}>
              {t('applyRange')}
            </button>
            <button type="button" className="studio-impact__cancel" onClick={cancelCustom}>
              {t('cancelRange')}
            </button>
          </div>
        </div>
      ) : null}

      {!customOpen && rangeError ? (
        <p className="studio-form__error" role="alert">
          {rangeError}
        </p>
      ) : null}

      {loading ? (
        <p className="studio-session-list__status" role="status">
          {t('loading')}
        </p>
      ) : null}

      {!loading && unavailable ? (
        <div className="studio-session-list__empty">
          <p className="studio-session-list__empty-title">{t('unavailableTitle')}</p>
          <p className="studio-session-list__empty-text">{t('unavailableBody')}</p>
        </div>
      ) : null}

      {!loading && error ? (
        <div className="studio-impact__error">
          <p className="studio-form__error" role="alert">
            {error}
          </p>
          <button
            type="button"
            className="studio-form__submit"
            onClick={() => void load(query, { force: true })}
          >
            {t('retry')}
          </button>
        </div>
      ) : null}

      {showBody && payload ? (
        <div className="studio-impact__body">
          {payload.practiceMetricsSuppressed ? (
            <div className="studio-session-list__empty">
              <p className="studio-session-list__empty-title">{t('privacyTitle')}</p>
              <p className="studio-session-list__empty-text">{t('privacyBody')}</p>
            </div>
          ) : null}

          {payload.empty && !payload.practiceMetricsSuppressed ? (
            <div className="studio-session-list__empty">
              <p className="studio-session-list__empty-title">{t('emptyTitle')}</p>
              <p className="studio-session-list__empty-text">{t('emptyBody')}</p>
            </div>
          ) : null}

          {showReturningFeature ? (
            <section className="studio-impact__returning" aria-labelledby="studio-impact-returning">
              <ReturningLandscape />
              {percentage != null ? (
                <p className="studio-impact__returning-percent">{percentage}%</p>
              ) : null}
              {percentage != null ? <span className="studio-impact__returning-divider" aria-hidden /> : null}
              <div id="studio-impact-returning" className="studio-impact__returning-statement">
                {t(returningStatementKey, { returning: returningCount, unique: uniqueCount })}
                <StudioFieldHint
                  id="studio-impact-returning-hint"
                  text={t('returningHint')}
                  label={t('returningHintLabel')}
                />
              </div>
            </section>
          ) : null}

          {showReturningQuiet ? (
            <section className="studio-impact__returning studio-impact__returning--quiet">
              <ReturningLandscape />
              {percentage != null ? (
                <p className="studio-impact__returning-percent">{percentage}%</p>
              ) : null}
              {percentage != null ? <span className="studio-impact__returning-divider" aria-hidden /> : null}
              <div className="studio-impact__returning-statement">
                {t(uniqueCount === 1 ? 'returningNoneOne' : 'returningNone')}
                <StudioFieldHint
                  id="studio-impact-returning-hint"
                  text={t('returningHint')}
                  label={t('returningHintLabel')}
                />
              </div>
            </section>
          ) : null}

          {showMetrics ? (
            <dl className="studio-impact__metrics">
              {practiceVisible && practice ? (
                <>
                  <MetricCard
                    icon={<UniquePractitionersIcon />}
                    label={t('uniquePractitioners')}
                    value={practice.uniquePractitioners}
                  />
                  <MetricCard
                    icon={<CompletedPracticesIcon />}
                    label={t('completedPractices')}
                    value={practice.completedPractices}
                  />
                  <MetricCard
                    icon={<PracticeTimeIcon />}
                    label={t('totalPracticeTime')}
                    value={durationLabel(t, practice.practiceDurationSeconds)}
                  />
                </>
              ) : null}
              {followersVisible && payload.followers.totalFollowers != null ? (
                <MetricCard
                  icon={<FollowersIcon />}
                  label={t('totalFollowers')}
                  value={payload.followers.totalFollowers}
                />
              ) : null}
              {followersVisible && payload.followers.newActiveFollowers != null ? (
                <MetricCard
                  icon={<NewFollowersIcon />}
                  label={t('newFollowers')}
                  value={payload.followers.newActiveFollowers}
                  hint={
                    <StudioFieldHint
                      id="studio-impact-followers-hint"
                      text={t('newFollowersHint')}
                      label={t('newFollowersHintLabel')}
                    />
                  }
                />
              ) : null}
            </dl>
          ) : null}

          {insightLabel && insightKey ? (
            <p className="studio-impact__insight">
              <InsightIcon />
              <span>{t(insightKey, { average: insightLabel })}</span>
            </p>
          ) : null}

          {sessionTableState === 'empty' || sessionTableState === 'rows' ? (
            <section className="studio-impact__sessions" aria-labelledby="studio-impact-sessions">
              <div className="studio-impact__sessions-head">
                <h3 id="studio-impact-sessions" className="studio-impact__sessions-title">
                  {t('sessionsTitle')}
                </h3>
              </div>

              {sessionTableState === 'empty' ? (
                <div className="studio-impact__sessions-empty">
                  <p className="studio-impact__sessions-empty-title">{t('sessionsEmptyTitle')}</p>
                  <p className="studio-impact__sessions-empty-text">{t('sessionsEmptyBody')}</p>
                </div>
              ) : (
                <>
                  <div className="studio-impact__sessions-table-wrap">
                    <table className="studio-impact__sessions-table">
                      <thead>
                        <tr>
                          <th scope="col">{t('sessionsPractice')}</th>
                          <th scope="col">{t('sessionsPractitioners')}</th>
                          <th scope="col">{t('sessionsCompletions')}</th>
                          <th scope="col">
                            <span className="studio-impact__sessions-returning">
                              {t('sessionsReturning')}
                              <StudioFieldHint
                                id="studio-impact-sessions-returning-hint"
                                text={t('sessionsReturningHint')}
                                label={t('sessionsReturningHintLabel')}
                              />
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sessionItems.map((item) => {
                          const title = item.title.trim() || t('untitledPractice');
                          return (
                            <tr key={item.guidedSessionId}>
                              <td>
                                <div className="studio-impact__session-practice">
                                  <SessionThumb url={item.thumbnailUrl} />
                                  <span className="studio-impact__session-title">{title}</span>
                                </div>
                              </td>
                              <td data-label={t('sessionsPractitioners')}>{item.uniquePractitioners}</td>
                              <td data-label={t('sessionsCompletions')}>{item.completedPractices}</td>
                              <td data-label={t('sessionsReturning')}>{sessionReturningLabel(item)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul className="studio-impact__session-cards">
                    {sessionItems.map((item) => {
                      const title = item.title.trim() || t('untitledPractice');
                      return (
                        <li key={item.guidedSessionId} className="studio-impact__session-card">
                          <div className="studio-impact__session-practice">
                            <SessionThumb url={item.thumbnailUrl} />
                            <span className="studio-impact__session-title">{title}</span>
                          </div>
                          <dl className="studio-impact__session-card-metrics">
                            <div>
                              <dt>{t('sessionsPractitioners')}</dt>
                              <dd>{item.uniquePractitioners}</dd>
                            </div>
                            <div>
                              <dt>{t('sessionsCompletions')}</dt>
                              <dd>{item.completedPractices}</dd>
                            </div>
                            <div>
                              <dt>
                                {t('sessionsReturning')}
                                <StudioFieldHint
                                  id={`studio-impact-session-returning-${item.guidedSessionId}`}
                                  text={t('sessionsReturningHint')}
                                  label={t('sessionsReturningHintLabel')}
                                />
                              </dt>
                              <dd>{sessionReturningLabel(item)}</dd>
                            </div>
                          </dl>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {sessionHasMore ? (
                <div className="studio-impact__sessions-more">
                  <button
                    type="button"
                    className="studio-form__submit"
                    onClick={() => void loadMoreSessions()}
                    disabled={loadingMore}
                    aria-busy={loadingMore}
                  >
                    {t('sessionsShowMore')}
                  </button>
                  {loadMoreError ? (
                    <p className="studio-form__error" role="alert">
                      {loadMoreError}
                    </p>
                  ) : null}
                </div>
              ) : loadMoreError ? (
                <p className="studio-form__error" role="alert">
                  {loadMoreError}
                </p>
              ) : null}
            </section>
          ) : null}

          {generatedAt ? (
            <p className="studio-impact__freshness">{t('updatedAt', { time: generatedAt })}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
