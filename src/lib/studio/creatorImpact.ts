import { StudioApiError } from '@/lib/api/studioApiClient';
import { getStudioApiErrorCode } from '@/lib/studio/parseStudioApiError';

export const CREATOR_IMPACT_PERIODS = ['7d', '30d', '90d'] as const;
export type CreatorImpactPeriod = (typeof CREATOR_IMPACT_PERIODS)[number];
export type CreatorImpactResponsePeriod = CreatorImpactPeriod | 'custom';
export const DEFAULT_CREATOR_IMPACT_PERIOD: CreatorImpactPeriod = '30d';
export const CREATOR_IMPACT_MAX_CUSTOM_DAYS = 90;

export const CREATOR_IMPACT_DISABLED_CODE = 'creator_impact_disabled';
export const CREATOR_IMPACT_REPORTING_TIME_ZONE = 'Asia/Jerusalem';

export type CreatorImpactQuery =
  | { kind: 'preset'; period: CreatorImpactPeriod }
  | { kind: 'custom'; startDate: string; endDate: string };

export const DEFAULT_CREATOR_IMPACT_QUERY: CreatorImpactQuery = {
  kind: 'preset',
  period: DEFAULT_CREATOR_IMPACT_PERIOD,
};

export type CreatorImpactCustomRangeError =
  | 'missing'
  | 'invalid'
  | 'future'
  | 'order'
  | 'too_long';

export type CreatorImpactPracticeMetrics = {
  uniquePractitioners: number;
  completedPractices: number;
  practiceDurationSeconds: number;
  returningPractitioners: number;
  returningPractitionerPercentage: number | null;
};

export type CreatorImpactFollowerMetrics = {
  totalFollowers: number | null;
  newActiveFollowers: number | null;
};

export type CreatorImpactSessionItem = {
  guidedSessionId: number;
  title: string;
  thumbnailUrl: string | null;
  uniquePractitioners: number;
  completedPractices: number;
  returningPractitioners: number;
  returningPractitionerPercentage: number | null;
};

export type CreatorImpactSessionPerformance = {
  items: CreatorImpactSessionItem[];
  hasMore: boolean;
};

export type CreatorImpactSessionTableState = 'absent' | 'hidden' | 'empty' | 'rows';

export type CreatorImpactPayload = {
  contractVersion: string | null;
  period: CreatorImpactResponsePeriod;
  periodDays: number | null;
  startDate: string | null;
  endDate: string | null;
  reportingTimezone: string;
  generatedAt: string | null;
  empty: boolean;
  practiceMetricsSuppressed: boolean;
  practice: CreatorImpactPracticeMetrics | null;
  followers: CreatorImpactFollowerMetrics;
  sessionPerformance: CreatorImpactSessionPerformance | null;
};

export type CreatorImpactRequestOptions = {
  includeSessions?: boolean;
  sessionCursor?: string | null;
};

export type CreatorImpactDurationParts = {
  hours: number;
  minutes: number;
  lessThanMinute: boolean;
  zero: boolean;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asNonNegativeInt(value: unknown): number | null {
  const number = asFiniteNumber(value);
  if (number == null || number < 0) return null;
  return Math.round(number);
}

function asPositiveInt(value: unknown): number | null {
  const number = asNonNegativeInt(value);
  if (number == null || number < 1) return null;
  return number;
}

function parseThumbnailUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseCreatorImpactSessionItem(value: unknown): CreatorImpactSessionItem | null {
  if (!isRecord(value)) return null;
  const guidedSessionId = asPositiveInt(value.guided_session_id);
  const uniquePractitioners = asNonNegativeInt(value.unique_practitioners);
  const completedPractices = asNonNegativeInt(value.completed_practices);
  const returningPractitioners = asNonNegativeInt(value.returning_practitioners);
  if (
    guidedSessionId == null ||
    uniquePractitioners == null ||
    completedPractices == null ||
    returningPractitioners == null
  ) {
    return null;
  }
  const returningFraction = asFiniteNumber(value.returning_practitioner_percentage);
  return {
    guidedSessionId,
    title: typeof value.title === 'string' ? value.title : '',
    thumbnailUrl: parseThumbnailUrl(value.thumbnail_url),
    uniquePractitioners,
    completedPractices,
    returningPractitioners,
    returningPractitionerPercentage:
      returningFraction == null || returningFraction < 0 ? null : returningFraction,
  };
}

export function parseCreatorImpactSessionPerformance(
  value: unknown,
): CreatorImpactSessionPerformance | null {
  if (value == null) return null;
  if (!isRecord(value)) return null;
  const rawItems = Array.isArray(value.items) ? value.items : [];
  const items: CreatorImpactSessionItem[] = [];
  const seen = new Set<number>();
  for (const raw of rawItems) {
    const item = parseCreatorImpactSessionItem(raw);
    if (!item || seen.has(item.guidedSessionId)) continue;
    seen.add(item.guidedSessionId);
    items.push(item);
  }
  return {
    items,
    hasMore: value.has_more === true,
  };
}

export function creatorImpactSessionCursor(item: CreatorImpactSessionItem): string {
  return `${item.uniquePractitioners}:${item.completedPractices}:${item.guidedSessionId}`;
}

export function appendCreatorImpactSessions(
  existing: CreatorImpactSessionItem[],
  incoming: CreatorImpactSessionItem[],
): CreatorImpactSessionItem[] {
  const seen = new Set(existing.map((item) => item.guidedSessionId));
  const next = [...existing];
  for (const item of incoming) {
    if (seen.has(item.guidedSessionId)) continue;
    seen.add(item.guidedSessionId);
    next.push(item);
  }
  return next;
}

export function mergeCreatorImpactSessionPage(
  current: CreatorImpactPayload,
  page: CreatorImpactPayload,
): CreatorImpactPayload {
  if (!current.sessionPerformance || !page.sessionPerformance) return current;
  return {
    ...current,
    sessionPerformance: {
      items: appendCreatorImpactSessions(
        current.sessionPerformance.items,
        page.sessionPerformance.items,
      ),
      hasMore: page.sessionPerformance.hasMore,
    },
  };
}

export function creatorImpactSessionTableState(
  payload: Pick<
    CreatorImpactPayload,
    'empty' | 'practiceMetricsSuppressed' | 'practice' | 'sessionPerformance'
  > | null,
): CreatorImpactSessionTableState {
  if (!payload || payload.sessionPerformance == null) return 'absent';
  if (payload.empty || payload.practiceMetricsSuppressed || payload.practice == null) {
    return 'hidden';
  }
  return payload.sessionPerformance.items.length === 0 ? 'empty' : 'rows';
}

export function isCreatorImpactPeriod(value: unknown): value is CreatorImpactPeriod {
  return value === '7d' || value === '30d' || value === '90d';
}

export function isCreatorImpactResponsePeriod(value: unknown): value is CreatorImpactResponsePeriod {
  return isCreatorImpactPeriod(value) || value === 'custom';
}

export function parseCreatorImpactPeriod(
  value: string | null | undefined,
  fallback: CreatorImpactPeriod = DEFAULT_CREATOR_IMPACT_PERIOD,
): CreatorImpactPeriod {
  return isCreatorImpactPeriod(value) ? value : fallback;
}

export function parseIsoDateParts(
  value: string | null | undefined,
): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isoDateUtcDay(value: string): number | null {
  const parts = parseIsoDateParts(value);
  if (!parts) return null;
  return Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000;
}

export function inclusiveCalendarDays(startDate: string, endDate: string): number | null {
  const start = isoDateUtcDay(startDate);
  const end = isoDateUtcDay(endDate);
  if (start == null || end == null) return null;
  return end - start + 1;
}

export function reportingDateInTimeZone(
  now: number,
  timeZone: string = CREATOR_IMPACT_REPORTING_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
}

export function validateCreatorImpactCustomRange(input: {
  startDate: string;
  endDate: string;
  today: string;
}): CreatorImpactCustomRangeError | null {
  if (!input.startDate.trim() || !input.endDate.trim()) return 'missing';
  if (!parseIsoDateParts(input.startDate) || !parseIsoDateParts(input.endDate)) return 'invalid';
  if (!parseIsoDateParts(input.today)) return 'invalid';
  if (input.startDate > input.today || input.endDate > input.today) return 'future';
  if (input.endDate < input.startDate) return 'order';
  const days = inclusiveCalendarDays(input.startDate, input.endDate);
  if (days == null || days < 1) return 'invalid';
  if (days > CREATOR_IMPACT_MAX_CUSTOM_DAYS) return 'too_long';
  return null;
}

export function creatorImpactQueriesEqual(
  left: CreatorImpactQuery,
  right: CreatorImpactQuery,
): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === 'preset' && right.kind === 'preset') return left.period === right.period;
  if (left.kind === 'custom' && right.kind === 'custom') {
    return left.startDate === right.startDate && left.endDate === right.endDate;
  }
  return false;
}

export function creatorImpactQueryKey(query: CreatorImpactQuery): string {
  return query.kind === 'preset'
    ? `preset:${query.period}`
    : `custom:${query.startDate}:${query.endDate}`;
}

export function creatorImpactRequestPath(
  query: CreatorImpactQuery | CreatorImpactPeriod,
  options?: CreatorImpactRequestOptions,
): string {
  const params = new URLSearchParams();
  if (typeof query === 'string') {
    params.set('period', query);
  } else if (query.kind === 'preset') {
    params.set('period', query.period);
  } else {
    params.set('start_date', query.startDate);
    params.set('end_date', query.endDate);
  }
  if (options?.includeSessions) {
    params.set('include_sessions', 'true');
  }
  const queryString = params.toString();
  const cursor = options?.sessionCursor?.trim();
  const cursorQuery = cursor ? `&session_cursor=${cursor}` : '';
  return `/api/studio/creator-impact/?${queryString}${cursorQuery}`;
}

export function isCreatorImpactDisabledError(error: unknown): boolean {
  return (
    error instanceof StudioApiError &&
    error.status === 403 &&
    getStudioApiErrorCode(error) === CREATOR_IMPACT_DISABLED_CODE
  );
}

export function isCreatorImpactBadRequestError(error: unknown): boolean {
  return error instanceof StudioApiError && error.status === 400;
}

export function parseCreatorImpactPayload(
  value: unknown,
  requested: CreatorImpactQuery | CreatorImpactPeriod,
): CreatorImpactPayload | null {
  if (!isRecord(value)) return null;

  const requestedPeriod: CreatorImpactResponsePeriod =
    typeof requested === 'string'
      ? requested
      : requested.kind === 'preset'
        ? requested.period
        : 'custom';
  const period = isCreatorImpactResponsePeriod(value.period) ? value.period : requestedPeriod;
  const privacy = isRecord(value.privacy) ? value.privacy : null;
  const summary = isRecord(value.summary) ? value.summary : null;
  if (!summary) return null;

  const practiceMetricsSuppressed = privacy?.practice_metrics_suppressed === true;
  const uniquePractitioners = asNonNegativeInt(summary.unique_practitioners);
  const completedPractices = asNonNegativeInt(summary.completed_practices);
  const practiceDurationSeconds = asNonNegativeInt(summary.practice_duration_seconds);
  const returningPractitioners = asNonNegativeInt(summary.returning_practitioners);
  const returningFraction = asFiniteNumber(summary.returning_practitioner_percentage);

  const practiceReady =
    uniquePractitioners != null &&
    completedPractices != null &&
    practiceDurationSeconds != null &&
    returningPractitioners != null;

  const practice: CreatorImpactPracticeMetrics | null =
    practiceMetricsSuppressed || !practiceReady
      ? null
      : {
          uniquePractitioners,
          completedPractices,
          practiceDurationSeconds,
          returningPractitioners,
          returningPractitionerPercentage:
            returningFraction == null || returningFraction < 0 ? null : returningFraction,
        };

  return {
    contractVersion: typeof value.contract_version === 'string' ? value.contract_version : null,
    period,
    periodDays: asNonNegativeInt(value.period_days),
    startDate: typeof value.start_date === 'string' ? value.start_date : null,
    endDate: typeof value.end_date === 'string' ? value.end_date : null,
    reportingTimezone:
      typeof value.reporting_timezone === 'string' && value.reporting_timezone.trim()
        ? value.reporting_timezone
        : CREATOR_IMPACT_REPORTING_TIME_ZONE,
    generatedAt: typeof value.generated_at === 'string' ? value.generated_at : null,
    empty: value.empty === true,
    practiceMetricsSuppressed,
    practice,
    followers: {
      totalFollowers: asNonNegativeInt(summary.total_followers),
      newActiveFollowers: asNonNegativeInt(summary.new_active_followers),
    },
    sessionPerformance: parseCreatorImpactSessionPerformance(value.session_performance),
  };
}

/** Whole percent from a 0–1 fraction. 0.3333 → 33. */
export function formatReturningPercentage(fraction: number): number {
  return Math.round(Math.max(0, fraction) * 100);
}

export function formatCreatorImpactSessionReturning(fraction: number | null): string {
  if (fraction == null) return '—';
  return `${formatReturningPercentage(fraction)}%`;
}

export function splitPracticeDuration(totalSeconds: number): CreatorImpactDurationParts {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds === 0) {
    return { hours: 0, minutes: 0, lessThanMinute: false, zero: true };
  }
  if (seconds < 60) {
    return { hours: 0, minutes: 0, lessThanMinute: true, zero: false };
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return { hours, minutes, lessThanMinute: false, zero: false };
}

export function formatCreatorImpactReportingDate(
  isoDate: string | null | undefined,
  locale: string,
): string | null {
  const parts = parseIsoDateParts(isoDate ?? null);
  if (!parts) return null;
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const intlLocale = locale === 'he' ? 'he-IL' : 'en-US';
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(utc);
}

export function formatCreatorImpactDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  locale: string,
): string | null {
  const start = formatCreatorImpactReportingDate(startDate, locale);
  const end = formatCreatorImpactReportingDate(endDate, locale);
  if (!start || !end) return null;
  return `${start} – ${end}`;
}

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

/** Compact calendar dates for the dashboard toolbar. Hebrew: 26.11.2026. */
export function formatCreatorImpactCompactDate(
  isoDate: string | null | undefined,
  locale: string,
): string | null {
  const parts = parseIsoDateParts(isoDate ?? null);
  if (!parts) return null;
  const day = padDatePart(parts.day);
  const month = padDatePart(parts.month);
  if (locale === 'he') return `${day}.${month}.${parts.year}`;
  return `${month}/${day}/${parts.year}`;
}

export function formatCreatorImpactCompactDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  locale: string,
): string | null {
  const start = formatCreatorImpactCompactDate(startDate, locale);
  const end = formatCreatorImpactCompactDate(endDate, locale);
  if (!start || !end) return null;
  return `${start} – ${end}`;
}

export function averageCompletedPracticesPerPractitioner(
  completedPractices: number,
  uniquePractitioners: number,
): number | null {
  if (
    !Number.isFinite(completedPractices) ||
    !Number.isFinite(uniquePractitioners) ||
    uniquePractitioners <= 0 ||
    completedPractices < 0
  ) {
    return null;
  }
  return completedPractices / uniquePractitioners;
}

export function formatCreatorImpactAverage(value: number, locale: string): string {
  const rounded = Math.round(value * 10) / 10;
  return new Intl.NumberFormat(locale === 'he' ? 'he-IL' : 'en-US', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(rounded);
}

export function creatorImpactRoundedAverage(value: number): number {
  return Math.round(value * 10) / 10;
}

export type CreatorImpactReturningStatementKey =
  | 'returningStatement'
  | 'returningStatementOneReturning'
  | 'returningStatementOneEach';

export function creatorImpactReturningStatementKey(
  returning: number,
  unique: number,
): CreatorImpactReturningStatementKey {
  if (returning === 1 && unique === 1) return 'returningStatementOneEach';
  if (returning === 1) return 'returningStatementOneReturning';
  return 'returningStatement';
}

export type CreatorImpactInsightKey =
  | 'insightAverage'
  | 'insightAverageOne'
  | 'insightAverageSingle'
  | 'insightAverageSingleOne';

export function creatorImpactInsightKey(
  average: number,
  uniquePractitioners: number,
): CreatorImpactInsightKey {
  const onePractice = creatorImpactRoundedAverage(average) === 1;
  if (uniquePractitioners === 1) {
    return onePractice ? 'insightAverageSingleOne' : 'insightAverageSingle';
  }
  return onePractice ? 'insightAverageOne' : 'insightAverage';
}

export function creatorImpactPracticeInsightAverage(
  payload: Pick<CreatorImpactPayload, 'empty' | 'practiceMetricsSuppressed' | 'practice'> | null,
): number | null {
  if (!payload || payload.empty || payload.practiceMetricsSuppressed || !payload.practice) {
    return null;
  }
  return averageCompletedPracticesPerPractitioner(
    payload.practice.completedPractices,
    payload.practice.uniquePractitioners,
  );
}

export function formatCreatorImpactGeneratedAt(
  iso: string | null | undefined,
  locale: string,
  timeZone: string = CREATOR_IMPACT_REPORTING_TIME_ZONE,
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const intlLocale = locale === 'he' ? 'he-IL' : 'en-US';
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function creatorImpactFollowersVisible(followers: CreatorImpactFollowerMetrics): boolean {
  return followers.totalFollowers != null || followers.newActiveFollowers != null;
}

export function creatorImpactQueryIsHistoricalCustom(
  query: CreatorImpactQuery,
  today: string,
): boolean {
  return query.kind === 'custom' && query.endDate < today;
}
