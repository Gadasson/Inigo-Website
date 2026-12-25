import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasContentReviewStudioAccess,
  parseStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  parseContentReviewPermissions,
  parseContentReviewReadiness,
} from '@/lib/api/studioContentReview';
import {
  CONTENT_REVIEW_STATUS_OPTIONS,
  canAccessContentReviewArea,
  canPublishContentReview,
  canReviewContent,
  contentReviewQueueHref,
  contentReviewPracticeLeadName,
  contentReviewUploaderName,
  creatorDisplayName,
  formatContentReviewDuration,
  parseContentReviewQueueSearchParams,
  resolveContentReviewReturnTo,
  reviewStatusLabelKey,
  toContentReviewQueueApiParams,
} from '@/lib/studio/contentReviewEditor';
import {
  CONTENT_REVIEW_ISSUE_CODES,
  buildContentReviewIssueViews,
  buildContentReviewSectionViews,
  contentReviewIssueMessageKey,
  contentReviewReadinessSummary,
  isKnownContentReviewIssueCode,
} from '@/lib/studio/contentReviewReadiness';
import {
  parseContentReviewStep,
  stepForReadinessSection,
} from '@/lib/studio/contentReviewSteps';
import { studioHomeView } from '@/lib/studio/studioAreas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('content review bootstrap access', () => {
  it('opens the area for reviewer-only accounts', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {},
        content_review: {
          can_review: true,
          can_publish: false,
          can_confirm_safety: false,
          can_approve_safety_profiles: false,
        },
      },
    });
    assert.equal(hasContentReviewStudioAccess(parsed), true);
    assert.equal(canReviewContent(parsed.contentReview), true);
    assert.equal(canPublishContentReview(parsed.contentReview), false);
    assert.equal(studioHomeView(parsed).showContentReview, true);
    assert.equal(studioHomeView(parsed).showNeutralEmpty, false);
  });

  it('opens the area for publisher-only accounts', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {},
        content_review: {
          can_review: false,
          can_publish: true,
          can_confirm_safety: false,
          can_approve_safety_profiles: false,
        },
      },
    });
    assert.equal(hasContentReviewStudioAccess(parsed), true);
    assert.equal(canAccessContentReviewArea(parsed), true);
    assert.equal(canReviewContent(parsed.contentReview), false);
    assert.equal(canPublishContentReview(parsed.contentReview), true);
  });

  it('treats a missing content_review block as closed on older backends', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
      },
    });
    assert.equal(parsed.contentReview.can_review, false);
    assert.equal(parsed.contentReview.can_publish, false);
    assert.equal(hasContentReviewStudioAccess(parsed), false);
    assert.equal(studioHomeView(parsed).showContentReview, false);
  });

  it('does not grant content review from creator capabilities alone', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {
          guided_sessions: true,
          challenges: true,
          recipes: true,
        },
      },
    });
    assert.equal(hasContentReviewStudioAccess(parsed), false);
    assert.equal(studioHomeView(parsed).showContentReview, false);
    assert.equal(studioHomeView(parsed).showSessionList, true);
  });

  it('keeps content review closed when Studio enabled is false', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: false,
        capabilities: {},
        content_review: {
          can_review: true,
          can_publish: true,
          can_confirm_safety: true,
          can_approve_safety_profiles: true,
        },
      },
    });
    assert.equal(parsed.enabled, false);
    assert.equal(hasContentReviewStudioAccess(parsed), false);
    assert.equal(studioHomeView(parsed).showContentReview, false);
  });

  it('allows legacy Studio entry from content review perms alone', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        is_studio_creator: false,
        content_review: {
          can_review: true,
          can_publish: false,
          can_confirm_safety: false,
          can_approve_safety_profiles: false,
        },
      },
    });
    assert.equal(parsed.contract, 'legacy');
    assert.equal(parsed.enabled, true);
    assert.equal(hasContentReviewStudioAccess(parsed), true);
    assert.equal(parsed.capabilities.guided_sessions, false);
  });
});

describe('content review queue filters', () => {
  it('defaults to requires attention and preserves pagination params', () => {
    const filters = parseContentReviewQueueSearchParams(new URLSearchParams());
    assert.equal(filters.management, 'requires_attention');
    assert.equal(filters.page, 1);

    const withFilters = parseContentReviewQueueSearchParams(
      new URLSearchParams({
        management: 'published',
        language: 'he',
        creator: 'noa',
        q: 'Morning',
        page: '2',
      }),
    );
    assert.equal(withFilters.management, 'published');
    assert.equal(withFilters.language, 'he');
    assert.equal(withFilters.creator, 'noa');
    assert.equal(withFilters.q, 'Morning');
    assert.equal(withFilters.page, 2);

    const api = toContentReviewQueueApiParams(withFilters);
    assert.equal(api.management, 'published');
    assert.equal(api.language, 'he');
    assert.equal(api.creator, 'noa');
    assert.equal(api.q, 'Morning');
    assert.equal(api.page, 2);
    assert.equal(api.page_size, 20);

    const href = contentReviewQueueHref(withFilters);
    assert.match(href, /management=published/);
    assert.match(href, /language=he/);
    assert.match(href, /page=2/);
    assert.match(href, /q=Morning/);
  });

  it('sends instructor search through the main q field', () => {
    const filters = parseContentReviewQueueSearchParams(
      new URLSearchParams({ management: 'all', q: 'נועה' }),
    );
    assert.equal(filters.q, 'נועה');
    assert.equal(toContentReviewQueueApiParams(filters).q, 'נועה');
    assert.equal(toContentReviewQueueApiParams(filters).creator, undefined);
  });

  it('sends the default requires_attention management filter', () => {
    const api = toContentReviewQueueApiParams(parseContentReviewQueueSearchParams(new URLSearchParams()));
    assert.equal(api.management, 'requires_attention');
    assert.equal(api.review_status, undefined);
    assert.equal(api.editorial_status, undefined);
  });

  it('covers every confirmed management filter', () => {
    for (const management of [
      'requires_attention',
      'approved_awaiting_publication',
      'published',
      'offline',
      'all',
      'archived',
    ]) {
      const filters = parseContentReviewQueueSearchParams(new URLSearchParams({ management }));
      assert.equal(filters.management, management);
      assert.equal(toContentReviewQueueApiParams(filters).management, management);
    }
  });

  it('rejects unknown review statuses back to requires attention', () => {
    const filters = parseContentReviewQueueSearchParams(
      new URLSearchParams({ review_status: 'available' }),
    );
    assert.equal(filters.management, 'requires_attention');
    assert.ok(CONTENT_REVIEW_STATUS_OPTIONS.includes('pending_review'));
  });

  it('maps legacy offline and published return paths onto management filters', () => {
    const offline = parseContentReviewQueueSearchParams(
      new URLSearchParams({ review_status: 'offline' }),
    );
    assert.equal(offline.management, 'offline');
    const published = parseContentReviewQueueSearchParams(
      new URLSearchParams({ editorial_status: 'live', q: 'RAM' }),
    );
    assert.equal(published.management, 'published');
    assert.equal(toContentReviewQueueApiParams(published).management, 'published');
    assert.equal(toContentReviewQueueApiParams(published).q, 'RAM');
  });

  it('falls back to legacy queue params when management is unsupported', () => {
    const published = parseContentReviewQueueSearchParams(
      new URLSearchParams({ management: 'published' }),
    );
    const api = toContentReviewQueueApiParams(published, { legacy: true });
    assert.equal(api.management, undefined);
    assert.equal(api.editorial_status, 'live');
  });

  it('keeps returnTo inside the content review area', () => {
    assert.equal(
      resolveContentReviewReturnTo('/studio/content-review?review_status=live&page=2'),
      '/studio/content-review?review_status=live&page=2',
    );
    assert.equal(resolveContentReviewReturnTo('/studio/guided-sessions/1'), '/studio/content-review');
    assert.equal(resolveContentReviewReturnTo('https://evil.example/'), '/studio/content-review');
  });
});

describe('content review readiness mapping', () => {
  it('maps known issue codes and keeps unknown codes graceful', () => {
    for (const code of CONTENT_REVIEW_ISSUE_CODES) {
      assert.equal(isKnownContentReviewIssueCode(code), true);
      assert.equal(contentReviewIssueMessageKey(code), `issues.${code}`);
    }
    assert.equal(isKnownContentReviewIssueCode('brand_new_future_code'), false);
    assert.equal(contentReviewIssueMessageKey('brand_new_future_code'), null);

    const readiness = parseContentReviewReadiness({
      ready_to_publish: false,
      overall_state: 'blocked',
      safety_enforcement_enabled: true,
      blocking_issue_count: 2,
      sections: {
        content: { key: 'content', state: 'ready', issues: [], details: {} },
        media: { key: 'media', state: 'ready', issues: [], details: {} },
        taxonomy: {
          key: 'taxonomy',
          state: 'warning',
          issues: [
            {
              code: 'no_sub_categories',
              severity: 'recommendation',
              message: 'Add sub-categories',
              fields: ['sub_categories'],
            },
          ],
          details: {},
        },
        safety: {
          key: 'safety',
          state: 'blocked',
          issues: [
            {
              code: 'safety_review_unconfirmed',
              severity: 'blocking',
              message: 'Safety not confirmed',
              fields: ['safety_review_state'],
            },
          ],
          details: {},
        },
        practice_flow: {
          key: 'practice_flow',
          state: 'blocked',
          issues: [
            {
              code: 'brand_new_future_code',
              severity: 'blocking',
              message: 'Future blocker from server',
              fields: [],
            },
          ],
          details: {},
        },
        publication: {
          key: 'publication',
          state: 'info',
          issues: [
            {
              code: 'not_pending_publication',
              severity: 'warning',
              message: 'Not pending',
              fields: [],
            },
          ],
          details: { review_status: 'live' },
        },
      },
    });

    const issues = buildContentReviewIssueViews(readiness);
    assert.equal(issues.some((issue) => issue.code === 'safety_review_unconfirmed' && issue.known), true);
    assert.equal(issues.some((issue) => issue.code === 'brand_new_future_code' && !issue.known), true);
    assert.equal(
      issues.find((issue) => issue.code === 'brand_new_future_code')?.serverMessage,
      'Future blocker from server',
    );
    assert.equal(stepForReadinessSection('safety'), 'safety');
    assert.equal(stepForReadinessSection('practice_flow'), 'practice');
    assert.equal(stepForReadinessSection('publication'), 'summary');

    const summary = contentReviewReadinessSummary(readiness);
    assert.equal(summary.readyToPublish, false);
    assert.equal(summary.overallState, 'blocked');
    assert.equal(summary.hasRecommendations, true);
    assert.equal(summary.hasWarnings, true);

    const sections = buildContentReviewSectionViews(readiness);
    assert.equal(sections.length, 6);
    assert.equal(sections.find((section) => section.key === 'publication')?.issues[0]?.code, 'not_pending_publication');
  });

  it('does not treat ready_to_publish as human approval by itself', () => {
    const readiness = parseContentReviewReadiness({
      ready_to_publish: true,
      overall_state: 'ready',
      safety_enforcement_enabled: true,
      blocking_issue_count: 0,
      sections: {
        publication: {
          key: 'publication',
          state: 'info',
          issues: [
            {
              code: 'already_live',
              severity: 'info',
              message: 'Already live',
            },
          ],
          details: { review_status: 'live' },
        },
      },
    });
    const summary = contentReviewReadinessSummary(readiness);
    assert.equal(summary.readyToPublish, true);
    assert.equal(reviewStatusLabelKey('live'), 'status.live');
    assert.notEqual(reviewStatusLabelKey('live'), 'readiness.overallReady');
  });
});

describe('content review helpers', () => {
  it('formats creators, durations, and steps', () => {
    assert.equal(
      creatorDisplayName({
        user_id: 1,
        username: 'noa',
        email: 'noa@example.com',
        display_name: 'Noa Lee',
      }),
      'Noa Lee',
    );
    assert.equal(
      creatorDisplayName({
        user_id: 1,
        username: 'noa',
        email: 'noa@example.com',
        display_name: null,
      }),
      'noa',
    );
    assert.equal(
      contentReviewPracticeLeadName({
        instructor_summary: { display_name: 'Legacy Instructor', instructor: 'Legacy Instructor' },
        creator_metadata: { instructor: 'Admin' },
        creator: null,
      }),
      'Legacy Instructor',
    );
    assert.equal(contentReviewUploaderName({ uploaded_by: { display_name: 'Studio Admin' } }), 'Studio Admin');
    assert.equal(formatContentReviewDuration(10, 600), '10:00');
    assert.equal(formatContentReviewDuration(null, 95), '1:35');
    assert.equal(parseContentReviewStep('safety'), 'safety');
    assert.equal(parseContentReviewStep('nope'), 'preview');
  });

  it('parses additive permissions without requiring every future action flag', () => {
    const permissions = parseContentReviewPermissions({
      can_review: true,
      can_publish: false,
      can_confirm_safety: true,
      can_approve_safety_profiles: false,
      permitted_actions: {
        view_queue: true,
        view_detail: true,
        view_readiness: true,
        future_action: true,
      },
    });
    assert.equal(permissions.can_review, true);
    assert.equal(permissions.permitted_actions.view_queue, true);
    assert.equal(permissions.permitted_actions.publish, false);
    assert.equal(permissions.permitted_actions.confirm_safety_review, false);
  });

  it('wires home create card copy and gate source', () => {
    const en = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8'),
    ) as { create: Record<string, string>; contentReview: Record<string, unknown> };
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { create: Record<string, string>; contentReview: Record<string, unknown> };
    assert.equal(en.create.contentReviewTitle, 'Practice Management');
    assert.equal(he.create.contentReviewTitle, 'ניהול תרגולים');
    assert.equal(
      he.create.contentReviewDesc,
      'בדיקה של תרגולים שהוגשו, פרסום תרגולים שאושרו, וניהול תרגולים שפורסמו או שהוסרו מהאפליקציה.',
    );
    assert.ok(en.contentReview.issues);
    assert.ok(he.contentReview.issues);

    const gateSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewCapabilityGate.tsx'),
      'utf8',
    );
    assert.match(gateSource, /hasContentReviewStudioAccess/);
  });
});
