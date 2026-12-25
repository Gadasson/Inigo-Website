import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { parseStudioAccess, hasCreatorImpactStudioAccess } from '@/lib/api/studioBootstrap';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { resolveStudioHomeTab, studioHomeView } from '@/lib/studio/studioAreas';
import {
  creatorImpactCacheIsFresh,
  createCreatorImpactCache,
} from '@/lib/studio/creatorImpactCache';
import {
  appendCreatorImpactSessions,
  averageCompletedPracticesPerPractitioner,
  creatorImpactFollowersVisible,
  creatorImpactInsightKey,
  creatorImpactPracticeInsightAverage,
  creatorImpactRequestPath,
  creatorImpactReturningStatementKey,
  creatorImpactSessionCursor,
  creatorImpactSessionTableState,
  formatCreatorImpactAverage,
  formatCreatorImpactCompactDateRange,
  formatCreatorImpactDateRange,
  formatCreatorImpactReportingDate,
  formatCreatorImpactSessionReturning,
  formatReturningPercentage,
  inclusiveCalendarDays,
  isCreatorImpactBadRequestError,
  isCreatorImpactDisabledError,
  mergeCreatorImpactSessionPage,
  parseCreatorImpactPayload,
  parseCreatorImpactPeriod,
  splitPracticeDuration,
  validateCreatorImpactCustomRange,
  type CreatorImpactPayload,
  type CreatorImpactQuery,
  type CreatorImpactSessionItem,
} from '@/lib/studio/creatorImpact';

const SAMPLE = {
  contract_version: '1.0',
  period: '30d',
  period_days: 30,
  start_date: '2026-11-26',
  end_date: '2026-12-25',
  start_utc: '2026-11-25T22:00:00Z',
  end_exclusive_utc: '2026-12-25T22:00:00Z',
  reporting_timezone: 'Asia/Jerusalem',
  generated_at: '2026-12-25T12:00:00Z',
  from_cache: false,
  empty: false,
  privacy: {
    practice_metrics_suppressed: false,
    reason: null,
  },
  summary: {
    unique_practitioners: 12,
    completed_practices: 20,
    practice_duration_seconds: 10800,
    returning_practitioners: 4,
    returning_practitioner_percentage: 0.3333,
    total_followers: 50,
    new_active_followers: 3,
  },
};

function payload(patch: Partial<CreatorImpactPayload> = {}): CreatorImpactPayload {
  const parsed = parseCreatorImpactPayload(SAMPLE, '30d');
  assert.ok(parsed);
  return { ...parsed, ...patch };
}

const SESSION_ITEM = {
  guided_session_id: 123,
  title: 'Example practice',
  thumbnail_url: null,
  unique_practitioners: 12,
  completed_practices: 23,
  returning_practitioners: 7,
  returning_practitioner_percentage: 0.5833,
};

function sessionItem(patch: Partial<CreatorImpactSessionItem> = {}): CreatorImpactSessionItem {
  return {
    guidedSessionId: 123,
    title: 'Example practice',
    thumbnailUrl: null,
    uniquePractitioners: 12,
    completedPractices: 23,
    returningPractitioners: 7,
    returningPractitionerPercentage: 0.5833,
    ...patch,
  };
}

describe('creator impact bootstrap access', () => {
  it('opens only when creator_impact.enabled is boolean true', () => {
    const enabled = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        creator_impact: { enabled: true },
      },
    });
    assert.equal(hasCreatorImpactStudioAccess(enabled), true);

    const disabled = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        creator_impact: { enabled: false },
      },
    });
    assert.equal(hasCreatorImpactStudioAccess(disabled), false);

    const missing = parseStudioAccess({
      studio_access: { enabled: true, capabilities: { guided_sessions: true } },
    });
    assert.equal(missing.creatorImpact.enabled, false);
    assert.equal(hasCreatorImpactStudioAccess(missing), false);
  });
});

describe('creator impact navigation', () => {
  it('falls back when Impact is requested without the bootstrap flag', () => {
    const parsed = parseStudioAccess({
      studio_access: { enabled: true, capabilities: { guided_sessions: true } },
    });
    assert.equal(resolveStudioHomeTab('impact', parsed), 'create');
    assert.equal(studioHomeView(parsed).showCreatorImpact, false);
  });
});

describe('creator impact contract parsing', () => {
  it('parses the confirmed 30d payload and request path', () => {
    const parsed = parseCreatorImpactPayload(SAMPLE, '30d');
    assert.ok(parsed);
    assert.equal(parsed.period, '30d');
    assert.equal(parsed.practice?.uniquePractitioners, 12);
    assert.equal(parsed.practice?.returningPractitionerPercentage, 0.3333);
    assert.equal(parsed.followers.totalFollowers, 50);
    assert.equal(parsed.followers.newActiveFollowers, 3);
    assert.equal(parsed.sessionPerformance, null);
    assert.equal(creatorImpactRequestPath('7d'), '/api/studio/creator-impact/?period=7d');
    assert.equal(creatorImpactRequestPath('30d'), '/api/studio/creator-impact/?period=30d');
    assert.equal(creatorImpactRequestPath('90d'), '/api/studio/creator-impact/?period=90d');
    assert.equal(
      creatorImpactRequestPath({ kind: 'preset', period: '30d' }),
      '/api/studio/creator-impact/?period=30d',
    );
    assert.equal(parseCreatorImpactPeriod('7d'), '7d');
    assert.equal(parseCreatorImpactPeriod('all'), '30d');
    assert.equal(creatorImpactRequestPath(parseCreatorImpactPeriod(null)).includes('creator_id'), false);
  });

  it('builds custom date requests without a period parameter', () => {
    const path = creatorImpactRequestPath({
      kind: 'custom',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
    });
    assert.equal(
      path,
      '/api/studio/creator-impact/?start_date=2026-10-01&end_date=2026-10-31',
    );
    assert.equal(path.includes('period='), false);
    const parsed = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        period: 'custom',
        period_days: 31,
        start_date: '2026-10-01',
        end_date: '2026-10-31',
      },
      { kind: 'custom', startDate: '2026-10-01', endDate: '2026-10-31' },
    );
    assert.ok(parsed);
    assert.equal(parsed.period, 'custom');
    assert.equal(parsed.startDate, '2026-10-01');
    assert.equal(parsed.endDate, '2026-10-31');
    assert.equal(parsed.practice?.uniquePractitioners, 12);
  });

  it('treats suppressed practice metrics as hidden and keeps followers', () => {
    const parsed = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        empty: false,
        privacy: { practice_metrics_suppressed: true, reason: 'small_cohort' },
        summary: {
          unique_practitioners: null,
          completed_practices: null,
          practice_duration_seconds: null,
          returning_practitioners: null,
          returning_practitioner_percentage: null,
          total_followers: 50,
          new_active_followers: 3,
        },
      },
      '30d',
    );
    assert.ok(parsed);
    assert.equal(parsed.practiceMetricsSuppressed, true);
    assert.equal(parsed.practice, null);
    assert.equal(creatorImpactFollowersVisible(parsed.followers), true);
    assert.equal(parsed.followers.totalFollowers, 50);

    const suppressedZeros = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        empty: false,
        privacy: { practice_metrics_suppressed: true, reason: 'small_cohort' },
        summary: {
          unique_practitioners: 0,
          completed_practices: 0,
          practice_duration_seconds: 0,
          returning_practitioners: 0,
          returning_practitioner_percentage: 0,
          total_followers: 50,
          new_active_followers: 3,
        },
        session_performance: {
          items: [SESSION_ITEM],
          has_more: false,
        },
      },
      '30d',
    );
    assert.ok(suppressedZeros);
    assert.equal(suppressedZeros.practiceMetricsSuppressed, true);
    assert.equal(suppressedZeros.practice, null);
    assert.equal(creatorImpactSessionTableState(suppressedZeros), 'hidden');
    assert.equal(creatorImpactFollowersVisible(suppressedZeros.followers), true);
  });

  it('keeps followers visible on the empty state', () => {
    const parsed = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        empty: true,
        summary: {
          unique_practitioners: 0,
          completed_practices: 0,
          practice_duration_seconds: 0,
          returning_practitioners: 0,
          returning_practitioner_percentage: 0,
          total_followers: 8,
          new_active_followers: 1,
        },
      },
      '30d',
    );
    assert.ok(parsed);
    assert.equal(parsed.empty, true);
    assert.equal(creatorImpactFollowersVisible(parsed.followers), true);
  });

  it('recognizes creator_impact_disabled', () => {
    const error = new StudioApiError('disabled', 403, { code: 'creator_impact_disabled' });
    assert.equal(isCreatorImpactDisabledError(error), true);
    assert.equal(
      isCreatorImpactDisabledError(new StudioApiError('nope', 403, { code: 'other' })),
      false,
    );
    assert.equal(isCreatorImpactBadRequestError(new StudioApiError('bad range', 400, {})), true);
  });
});

describe('creator impact custom range validation', () => {
  const today = '2026-12-25';

  it('accepts inclusive ranges from one to 90 days, including a single day', () => {
    assert.equal(inclusiveCalendarDays('2026-10-01', '2026-10-01'), 1);
    assert.equal(inclusiveCalendarDays('2026-10-01', '2026-10-31'), 31);
    assert.equal(inclusiveCalendarDays('2026-09-27', '2026-12-25'), 90);
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-12-25',
        endDate: '2026-12-25',
        today,
      }),
      null,
    );
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-09-27',
        endDate: '2026-12-25',
        today,
      }),
      null,
    );
  });

  it('rejects missing, inverted, future, and longer-than-90-day ranges', () => {
    assert.equal(
      validateCreatorImpactCustomRange({ startDate: '', endDate: '2026-12-01', today }),
      'missing',
    );
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-12-10',
        endDate: '2026-12-01',
        today,
      }),
      'order',
    );
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-12-20',
        endDate: '2026-12-26',
        today,
      }),
      'future',
    );
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-09-26',
        endDate: '2026-12-25',
        today,
      }),
      'too_long',
    );
    assert.equal(
      validateCreatorImpactCustomRange({
        startDate: '2026-02-30',
        endDate: '2026-03-01',
        today,
      }),
      'invalid',
    );
  });
});

describe('creator impact formatting', () => {
  it('formats returning percentage from a fraction and duration from seconds', () => {
    assert.equal(formatReturningPercentage(0.3333), 33);
    assert.equal(formatReturningPercentage(1), 100);
    assert.deepEqual(splitPracticeDuration(10800), {
      hours: 3,
      minutes: 0,
      lessThanMinute: false,
      zero: false,
    });
    assert.deepEqual(splitPracticeDuration(5400), {
      hours: 1,
      minutes: 30,
      lessThanMinute: false,
      zero: false,
    });
    assert.deepEqual(splitPracticeDuration(45), {
      hours: 0,
      minutes: 0,
      lessThanMinute: true,
      zero: false,
    });
  });

  it('formats reporting dates without shifting the calendar day', () => {
    assert.equal(formatCreatorImpactReportingDate('2026-11-26', 'he'), '26 בנובמבר 2026');
    assert.equal(formatCreatorImpactReportingDate('2026-12-25', 'en'), 'December 25, 2026');
    assert.equal(
      formatCreatorImpactDateRange('2026-11-26', '2026-12-25', 'he'),
      '26 בנובמבר 2026 – 25 בדצמבר 2026',
    );
    assert.equal(
      formatCreatorImpactCompactDateRange('2026-11-26', '2026-12-25', 'he'),
      '26.11.2026 – 25.12.2026',
    );
    assert.equal(
      formatCreatorImpactCompactDateRange('2026-11-26', '2026-12-25', 'en'),
      '11/26/2026 – 12/25/2026',
    );
  });

  it('computes a localized average with at most one decimal place', () => {
    assert.equal(averageCompletedPracticesPerPractitioner(54, 18), 3);
    assert.equal(averageCompletedPracticesPerPractitioner(20, 12), 20 / 12);
    assert.equal(averageCompletedPracticesPerPractitioner(10, 0), null);
    assert.equal(formatCreatorImpactAverage(3, 'he'), '3');
    assert.equal(formatCreatorImpactAverage(20 / 12, 'en'), '1.7');
    assert.equal(creatorImpactPracticeInsightAverage(payload()), 20 / 12);
    assert.equal(creatorImpactPracticeInsightAverage(payload({ empty: true })), null);
    assert.equal(
      creatorImpactPracticeInsightAverage(payload({ practiceMetricsSuppressed: true, practice: null })),
      null,
    );
  });
});

describe('creator impact cache', () => {
  it('deduplicates concurrent loads and reuses a fresh response', async () => {
    const now = Date.parse('2026-12-25T12:00:00Z');
    const cache = createCreatorImpactCache({ now: () => now, freshnessMs: 5 * 60 * 1000 });
    let fetches = 0;
    const fetch = async () => {
      fetches += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return payload();
    };

    const query: CreatorImpactQuery = { kind: 'preset', period: '30d' };
    const [first, second] = await Promise.all([
      cache.load({ userId: 'a', query, fetch }),
      cache.load({ userId: 'a', query, fetch }),
    ]);
    assert.equal(fetches, 1);
    assert.equal(first.followers.totalFollowers, 50);
    assert.equal(second.period, '30d');

    const cached = await cache.load({ userId: 'a', query, fetch });
    assert.equal(fetches, 1);
    assert.equal(cached.practice?.completedPractices, 20);
  });

  it('isolates accounts and ignores a previous account after a switch', async () => {
    const cache = createCreatorImpactCache({
      now: () => Date.parse('2026-12-25T12:00:00Z'),
    });
    const query: CreatorImpactQuery = { kind: 'preset', period: '30d' };
    await cache.load({
      userId: 'a',
      query,
      fetch: async () => payload(),
    });
    assert.equal(cache.read('a', query)?.followers.totalFollowers, 50);

    cache.isolateAccount('b');
    assert.equal(cache.read('b', query), null);
    assert.equal(cache.read('a', query), null);

    let resolveLate: ((value: CreatorImpactPayload) => void) | undefined;
    const lateQuery: CreatorImpactQuery = { kind: 'preset', period: '7d' };
    const late = cache.load({
      userId: 'b',
      query: lateQuery,
      fetch: () =>
        new Promise<CreatorImpactPayload>((resolve) => {
          resolveLate = resolve;
        }),
    });
    cache.isolateAccount('c');
    resolveLate?.(payload({ period: '7d' }));
    await late;
    assert.equal(cache.read('c', lateQuery), null);
    assert.equal(cache.activeUserId(), 'c');
  });

  it('treats a reporting-date rollover as stale even inside the freshness window', () => {
    const entry = {
      userId: 'a',
      query: { kind: 'preset', period: '30d' } as const,
      payload: payload({ endDate: '2026-12-25' }),
      storedAt: Date.parse('2026-12-25T20:00:00Z'),
    };
    assert.equal(
      creatorImpactCacheIsFresh({
        entry,
        now: Date.parse('2026-12-25T20:01:00Z'),
        freshnessMs: 5 * 60 * 1000,
      }),
      true,
    );
    assert.equal(
      creatorImpactCacheIsFresh({
        entry,
        now: Date.parse('2026-12-25T22:30:00Z'),
        freshnessMs: 5 * 60 * 1000,
      }),
      false,
    );
  });

  it('keeps a historical custom range fresh inside the client window', async () => {
    const now = Date.parse('2026-12-25T12:00:00Z');
    const cache = createCreatorImpactCache({ now: () => now, freshnessMs: 5 * 60 * 1000 });
    const query: CreatorImpactQuery = {
      kind: 'custom',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
    };
    let fetches = 0;
    const historical = payload({
      period: 'custom',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
    });
    await cache.load({
      userId: 'a',
      query,
      fetch: async () => {
        fetches += 1;
        return historical;
      },
    });
    assert.equal(fetches, 1);
    assert.equal(cache.read('a', query)?.endDate, '2026-10-31');
    await cache.load({
      userId: 'a',
      query,
      fetch: async () => {
        fetches += 1;
        return historical;
      },
    });
    assert.equal(fetches, 1);
    assert.equal(
      cache.read('a', {
        kind: 'custom',
        startDate: '2026-10-01',
        endDate: '2026-10-30',
      }),
      null,
    );
  });
});

describe('creator impact studio entry', () => {
  it('does not request impact during bootstrap or ordinary Studio entry', () => {
    const files = [
      'src/lib/api/studioBootstrap.ts',
      'src/contexts/StudioAccessContext.tsx',
      'src/lib/studio/studioBootstrapLifecycle.ts',
      'src/components/studio/StudioGate.tsx',
      'src/components/studio/StudioShell.tsx',
      'src/app/studio/page.tsx',
      'src/app/studio/layout.tsx',
    ];
    for (const file of files) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');
      assert.equal(source.includes('creator-impact'), false, file);
      assert.equal(source.includes('fetchCreatorImpact'), false, file);
    }

    const home = readFileSync(join(process.cwd(), 'src/components/studio/CreatorHome.tsx'), 'utf8');
    assert.match(home, /visibleTab === 'impact'/);
    assert.match(home, /CreatorImpactDashboard active/);
    const createBlock = home.slice(
      home.indexOf("visibleTab === 'create'"),
      home.indexOf("visibleTab === 'manage'"),
    );
    assert.equal(createBlock.includes('CreatorImpactDashboard'), false);

    const dashboard = readFileSync(
      join(process.cwd(), 'src/components/studio/impact/CreatorImpactDashboard.tsx'),
      'utf8',
    );
    assert.equal(dashboard.includes('creator_id'), false);
    assert.match(dashboard, /hasCreatorImpactStudioAccess/);
    assert.equal(dashboard.includes('addEventListener(\'focus\''), false);
    assert.equal(dashboard.includes('visibilitychange'), false);
    assert.match(dashboard, /onChange=\{\(event\) => setDraftStart\(event.target.value\)\}/);
    assert.match(dashboard, /onChange=\{\(event\) => setDraftEnd\(event.target.value\)\}/);
    assert.equal(dashboard.includes('onChange={(event) => setQuery'), false);
    assert.match(dashboard, /onClick=\{applyCustom\}/);
    assert.match(dashboard, /onClick=\{cancelCustom\}/);
    assert.match(dashboard, /setCustomOpen\(false\)/);
    assert.match(dashboard, /creatorImpactPracticeInsightAverage/);
    assert.match(dashboard, /StudioFieldHint/);
    assert.match(dashboard, /studio-impact__insight/);
    assert.equal(dashboard.includes('fetchCreatorImpact'), true);
    assert.equal(dashboard.includes('/api/studio/creator-impact/sessions'), false);
    const cancelFn = dashboard.slice(
      dashboard.indexOf('const cancelCustom'),
      dashboard.indexOf('const applyCustom'),
    );
    assert.equal(cancelFn.includes('load('), false);
    assert.equal(cancelFn.includes('setQuery'), false);
  });

  it('keeps Hebrew and English empty, privacy, and follower copy', () => {
    const en = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8'),
    ) as { impact: Record<string, string>; home: Record<string, string> };
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { impact: Record<string, string>; home: Record<string, string> };
    assert.equal(he.home.tabImpact, 'נתונים ותובנות');
    assert.equal(he.home.impactLede, 'סקירה של התרגולים, הקהל והפעילות שלך באיניגו.');
    assert.equal(he.impact.emptyTitle, 'אין נתוני תרגול בתקופה שנבחרה');
    assert.equal(he.impact.emptyBody, 'אפשר לבחור תקופה אחרת כדי לצפות בנתונים קודמים.');
    assert.equal(
      he.impact.privacyBody,
      'כדי לשמור על פרטיות המתרגלים, נתוני התרגול יוצגו לאחר שיצטבר מספיק מידע.',
    );
    assert.equal(he.impact.returningHint, 'אנשים שהשלימו לפחות שני תרגולים שלך בתקופה שנבחרה.');
    assert.equal(he.impact.returningStatement, '{returning} מתוך {unique} מתרגלים חזרו לתרגל איתך');
    assert.equal(he.impact.returningStatementOneEach, 'מתרגל אחד חזר לתרגל איתך');
    assert.equal(
      he.impact.returningStatementOneReturning,
      'מתרגל אחד מתוך {unique} מתרגלים חזר לתרגל איתך',
    );
    assert.equal(he.impact.returningNoneOne, 'המתרגל בתקופה הזו עדיין לא חזר לתרגל איתך.');
    assert.equal(
      he.impact.insightAverage,
      'בממוצע, כל מתרגל השלים {average} תרגולים שלך בתקופה שנבחרה.',
    );
    assert.equal(he.impact.insightAverageOne, 'בממוצע, כל מתרגל השלים תרגול אחד שלך בתקופה שנבחרה.');
    assert.equal(he.impact.insightAverageSingleOne, 'המתרגל השלים תרגול אחד שלך בתקופה שנבחרה.');
    assert.equal(he.impact.durationHours.includes('שעה אחת'), true);
    assert.equal(he.impact.durationMinutes.includes('דקה אחת'), true);
    assert.equal(en.home.tabImpact, 'Analytics & Insights');
    assert.equal(en.home.impactLede, 'An overview of your practices, audience and activity on Inigo.');
    assert.equal(en.impact.emptyTitle, 'No practice data for the selected period');
    assert.equal(en.impact.returningStatementOneEach, 'One practitioner returned to practice with you');
    assert.equal(en.impact.insightAverageSingleOne, 'The practitioner completed 1 of your practices in the selected period.');
    assert.equal(en.impact.periodCustom, 'Custom range');
    assert.equal(he.impact.periodCustom, 'טווח תאריכים');
    assert.equal(en.impact.totalFollowers, 'Total followers');
    assert.equal(he.impact.totalFollowers, 'סה״כ עוקבים');
    assert.equal(he.impact.newFollowers, 'עוקבים חדשים');
    assert.equal(en.impact.newFollowers, 'New followers');
    assert.equal(he.impact.uniquePractitioners, 'מתרגלים ייחודיים');
    assert.equal(he.impact.completedPractices, 'תרגולים שהושלמו');
    assert.equal(he.impact.totalPracticeTime, 'זמן תרגול מצטבר');
    assert.equal(he.impact.sessionsTitle, 'ביצועי התרגולים');
    assert.equal(en.impact.sessionsTitle, 'Practice performance');
    assert.equal(he.impact.sessionsPractice, 'תרגול');
    assert.equal(he.impact.sessionsPractitioners, 'מתרגלים');
    assert.equal(he.impact.sessionsCompletions, 'השלמות');
    assert.equal(he.impact.sessionsReturning, 'אחוז חוזרים');
    assert.equal(
      he.impact.sessionsReturningHint,
      'אחוז המתרגלים שהשלימו את אותו התרגול לפחות פעמיים בתקופה שנבחרה.',
    );
    assert.equal(
      en.impact.sessionsReturningHint,
      'The percentage of practitioners who completed this practice at least twice during the selected period.',
    );
    assert.equal(he.impact.sessionsEmptyTitle, 'עדיין אין ביצועים לפי תרגול להצגה.');
    assert.equal(he.impact.sessionsEmptyBody, 'כשיהיו השלמות בתקופה שנבחרה, פירוט התרגולים יופיע כאן.');
    assert.equal(JSON.stringify(he.impact).includes('לפחות 5'), false);
    assert.equal(JSON.stringify(en.impact).includes('at least 5'), false);
    assert.equal(en.impact.sessionsShowMore, 'Show more practices');
    assert.equal(he.impact.sessionsShowMore, 'הצגת תרגולים נוספים');
  });
});

describe('creator impact session performance', () => {
  it('builds one combined request and an unencoded continuation cursor', () => {
    assert.equal(
      creatorImpactRequestPath('30d', { includeSessions: true }),
      '/api/studio/creator-impact/?period=30d&include_sessions=true',
    );
    assert.equal(
      creatorImpactRequestPath(
        { kind: 'custom', startDate: '2026-10-01', endDate: '2026-10-31' },
        { includeSessions: true },
      ),
      '/api/studio/creator-impact/?start_date=2026-10-01&end_date=2026-10-31&include_sessions=true',
    );
    assert.equal(
      creatorImpactRequestPath('30d', { includeSessions: true, sessionCursor: '5:9:3' }),
      '/api/studio/creator-impact/?period=30d&include_sessions=true&session_cursor=5:9:3',
    );
    const fetchSource = readFileSync(
      join(process.cwd(), 'src/lib/api/studioCreatorImpact.ts'),
      'utf8',
    );
    assert.match(fetchSource, /includeSessions: true/);
    assert.equal(fetchSource.includes('session_performance'), false);
    const dashboard = readFileSync(
      join(process.cwd(), 'src/components/studio/impact/CreatorImpactDashboard.tsx'),
      'utf8',
    );
    assert.equal(dashboard.includes('include_sessions'), false);
    assert.match(dashboard, /fetchCreatorImpact\(token, nextQuery\)/);
    assert.match(dashboard, /sessionCursor: creatorImpactSessionCursor/);
    assert.equal(dashboard.includes('IntersectionObserver'), false);
    assert.equal(dashboard.includes('creator-impact/sessions'), false);
  });

  it('parses session rows, keeps backend order, and formats returning percentages', () => {
    const parsed = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        session_performance: {
          items: [
            SESSION_ITEM,
            {
              ...SESSION_ITEM,
              guided_session_id: 99,
              title: 'Second',
              thumbnail_url: '  https://cdn.example/thumb.jpg  ',
              returning_practitioner_percentage: 0,
            },
            { guided_session_id: 7, title: 'Broken' },
          ],
          has_more: true,
        },
      },
      '30d',
    );
    assert.ok(parsed);
    assert.equal(parsed.practice?.uniquePractitioners, 12);
    assert.equal(parsed.sessionPerformance?.items.length, 2);
    assert.equal(parsed.sessionPerformance?.items[0]?.guidedSessionId, 123);
    assert.equal(parsed.sessionPerformance?.items[1]?.guidedSessionId, 99);
    assert.equal(parsed.sessionPerformance?.items[0]?.thumbnailUrl, null);
    assert.equal(parsed.sessionPerformance?.items[1]?.thumbnailUrl, 'https://cdn.example/thumb.jpg');
    assert.equal(parsed.sessionPerformance?.hasMore, true);
    assert.equal(formatReturningPercentage(0.5833), 58);
    assert.equal(formatCreatorImpactSessionReturning(0.5833), '58%');
    assert.equal(formatCreatorImpactSessionReturning(0), '0%');
    assert.equal(formatCreatorImpactSessionReturning(null), '—');
  });

  it('hides the table when sessions are absent, empty overall, or privacy-suppressed', () => {
    assert.equal(creatorImpactSessionTableState(payload()), 'absent');
    assert.equal(
      creatorImpactSessionTableState(
        payload({
          empty: true,
          sessionPerformance: { items: [], hasMore: false },
        }),
      ),
      'hidden',
    );
    assert.equal(
      creatorImpactSessionTableState(
        payload({
          practiceMetricsSuppressed: true,
          practice: null,
          sessionPerformance: { items: [sessionItem()], hasMore: false },
        }),
      ),
      'hidden',
    );
    assert.equal(
      creatorImpactSessionTableState(
        payload({ sessionPerformance: { items: [], hasMore: false } }),
      ),
      'empty',
    );
    assert.equal(
      creatorImpactSessionTableState(
        payload({ sessionPerformance: { items: [sessionItem()], hasMore: false } }),
      ),
      'rows',
    );
    assert.equal(
      creatorImpactSessionTableState(
        payload({
          practice: {
            uniquePractitioners: 1,
            completedPractices: 1,
            practiceDurationSeconds: 60,
            returningPractitioners: 0,
            returningPractitionerPercentage: 0,
          },
          sessionPerformance: {
            items: [sessionItem({ uniquePractitioners: 1, completedPractices: 1, returningPractitioners: 0, returningPractitionerPercentage: 0 })],
            hasMore: false,
          },
        }),
      ),
      'rows',
    );
  });

  it('parses a single practitioner and a genuine zero returning rate', () => {
    const parsed = parseCreatorImpactPayload(
      {
        ...SAMPLE,
        empty: false,
        privacy: { practice_metrics_suppressed: false, reason: null },
        summary: {
          unique_practitioners: 1,
          completed_practices: 1,
          practice_duration_seconds: 60,
          returning_practitioners: 0,
          returning_practitioner_percentage: 0,
          total_followers: 2,
          new_active_followers: 0,
        },
        session_performance: {
          items: [
            {
              guided_session_id: 8,
              title: 'First practice',
              thumbnail_url: null,
              unique_practitioners: 1,
              completed_practices: 1,
              returning_practitioners: 0,
              returning_practitioner_percentage: 0,
            },
          ],
          has_more: false,
        },
      },
      '30d',
    );
    assert.ok(parsed);
    assert.equal(parsed.empty, false);
    assert.equal(parsed.practiceMetricsSuppressed, false);
    assert.equal(parsed.practice?.uniquePractitioners, 1);
    assert.equal(parsed.practice?.returningPractitioners, 0);
    assert.equal(parsed.practice?.returningPractitionerPercentage, 0);
    assert.equal(formatReturningPercentage(parsed.practice?.returningPractitionerPercentage ?? -1), 0);
    assert.equal(parsed.sessionPerformance?.items[0]?.uniquePractitioners, 1);
    assert.equal(creatorImpactSessionTableState(parsed), 'rows');
    assert.equal(creatorImpactReturningStatementKey(1, 1), 'returningStatementOneEach');
    assert.equal(creatorImpactReturningStatementKey(1, 4), 'returningStatementOneReturning');
    assert.equal(creatorImpactInsightKey(1, 1), 'insightAverageSingleOne');
    assert.equal(creatorImpactInsightKey(1, 3), 'insightAverageOne');
    assert.equal(creatorImpactSessionCursor(parsed.sessionPerformance!.items[0]!), '1:1:8');
  });

  it('builds the last-row cursor and appends without duplicates or replacing the summary', () => {
    const first = sessionItem();
    const second = sessionItem({
      guidedSessionId: 44,
      uniquePractitioners: 5,
      completedPractices: 9,
    });
    assert.equal(creatorImpactSessionCursor(second), '5:9:44');
    assert.deepEqual(
      appendCreatorImpactSessions([first], [first, second]).map((item) => item.guidedSessionId),
      [123, 44],
    );

    const current = payload({
      sessionPerformance: { items: [first], hasMore: true },
    });
    const page = payload({
      practice: {
        uniquePractitioners: 99,
        completedPractices: 99,
        practiceDurationSeconds: 1,
        returningPractitioners: 1,
        returningPractitionerPercentage: 0.1,
      },
      sessionPerformance: { items: [first, second], hasMore: false },
    });
    const merged = mergeCreatorImpactSessionPage(current, page);
    assert.equal(merged.practice?.uniquePractitioners, 12);
    assert.deepEqual(
      merged.sessionPerformance?.items.map((item) => item.guidedSessionId),
      [123, 44],
    );
    assert.equal(merged.sessionPerformance?.hasMore, false);
    assert.equal(
      mergeCreatorImpactSessionPage(current, payload()).sessionPerformance?.items.length,
      1,
    );
  });

  it('keeps a paginated combined payload in the five-minute account cache', async () => {
    const now = Date.parse('2026-12-25T12:00:00Z');
    const cache = createCreatorImpactCache({ now: () => now, freshnessMs: 5 * 60 * 1000 });
    const query: CreatorImpactQuery = { kind: 'preset', period: '30d' };
    const initial = payload({
      sessionPerformance: { items: [sessionItem()], hasMore: true },
    });
    await cache.load({
      userId: 'a',
      query,
      fetch: async () => initial,
    });
    const merged = mergeCreatorImpactSessionPage(
      initial,
      payload({
        sessionPerformance: {
          items: [sessionItem({ guidedSessionId: 44, uniquePractitioners: 5, completedPractices: 9 })],
          hasMore: false,
        },
      }),
    );
    cache.write('a', query, merged);
    assert.equal(cache.read('a', query)?.sessionPerformance?.items.length, 2);
    cache.isolateAccount('b');
    assert.equal(cache.read('b', query), null);
    assert.equal(cache.read('a', query), null);
  });

  it('resets continuation on period change and ignores stale dashboard responses', () => {
    const dashboard = readFileSync(
      join(process.cwd(), 'src/components/studio/impact/CreatorImpactDashboard.tsx'),
      'utf8',
    );
    assert.match(dashboard, /const seq = \+\+requestSeq.current;/);
    assert.match(dashboard, /if \(seq !== requestSeq.current\) return;/);
    assert.match(dashboard, /loadMoreLock.current/);
    assert.match(dashboard, /creatorImpactCache.write\(accountId, activeQuery, merged\)/);
    assert.match(dashboard, /mergeCreatorImpactSessionPage/);
    assert.match(dashboard, /studio-impact__session-thumb--empty/);
    assert.match(dashboard, /studio-impact__session-thumb-icon/);
    assert.match(dashboard, /onError=\{\(\) => setFailed\(true\)\}/);
    assert.match(dashboard, /loading="lazy"/);
    assert.match(dashboard, /sessionsEmptyTitle/);
    assert.match(dashboard, /returningNoneOne/);
    assert.match(dashboard, /returningPractitionerPercentage != null/);
    assert.match(dashboard, /returningCount === 0/);
    assert.equal(dashboard.includes('לפחות 5'), false);
    assert.equal(dashboard.includes("t('emptyTitle')") && dashboard.includes('sessionsEmptyTitle'), true);
    const loadMore = dashboard.slice(
      dashboard.indexOf('const loadMoreSessions'),
      dashboard.indexOf('const openCustom'),
    );
    assert.match(loadMore, /if \(seq !== requestSeq.current\) return;/);
    assert.match(loadMore, /creatorImpactQueriesEqual\(queryRef.current, activeQuery\)/);
    assert.match(loadMore, /userIdRef.current !== accountId/);
    assert.equal(loadMore.includes('setPayload(null)'), false);
  });
});
