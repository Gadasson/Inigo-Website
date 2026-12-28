import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  canPublishCreatorUpdatesAsInigo,
  hasCreatorUpdatesReviewStudioAccess,
  hasCreatorUpdatesStudioAccess,
  parseStudioAccess,
  parseStudioCreatorIdentity,
} from '@/lib/api/studioBootstrap';
import {
  createCreatorUpdateListCache,
} from '@/lib/studio/creatorUpdateCache';
import {
  buildCreatorUpdateWritePayload,
  creatorUpdateKindLocked,
  creatorUpdateListRequestPath,
  creatorUpdatePendingLiveEdit,
  creatorUpdatePreviewDisplayName,
  creatorUpdatePreviewPhotoUrl,
  creatorUpdatePromotionDisplay,
  creatorUpdateWritePromotionEndsAt,
  emptyCreatorUpdateForm,
  exclusiveEndIsoForInclusiveDate,
  formFromCreatorUpdate,
  inclusiveDateFromExclusiveEnd,
  parseCreatorUpdateListPage,
  parseCreatorUpdateRecord,
  validateCreatorUpdateForm,
  type CreatorUpdateFormValues,
  type CreatorUpdateListPage,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';
import {
  CREATOR_UPDATES_NEW_HREF,
  resolveStudioHomeTab,
  studioHomeHref,
  studioHomeView,
} from '@/lib/studio/studioAreas';

function access(studio_access: Record<string, unknown>) {
  return parseStudioAccess({ studio_access });
}

const SAMPLE = {
  id: 7,
  kind: 'invitation',
  status: 'draft',
  publisher_id: 3,
  created_by_id: 3,
  world_signal_id: null,
  title: 'Sunday workshop',
  body: 'A free gathering.',
  image_url: null,
  external_url: 'https://example.com/workshop',
  expires_at: '2027-02-02T00:00:00+02:00',
  promotion_ends_at: '2027-01-20T00:00:00+02:00',
  approved: null,
  published_at: null,
  promotion_starts_at: null,
  promotion_ended_at: null,
  withdrawn_at: null,
  review_feedback: null,
  created_at: '2026-12-25T10:00:00+00:00',
  updated_at: '2026-12-25T10:00:00+00:00',
  publicly_available: false,
  promotion_eligible: false,
  permitted_actions: {
    edit: true,
    submit: true,
    delete: true,
    withdraw: false,
    end_promotion: false,
    upload_image: true,
  },
};

function record(patch: Partial<CreatorUpdateRecord> = {}): CreatorUpdateRecord {
  const parsed = parseCreatorUpdateRecord(SAMPLE);
  assert.ok(parsed);
  return { ...parsed, ...patch };
}

function form(patch: Partial<CreatorUpdateFormValues> = {}): CreatorUpdateFormValues {
  return {
    ...emptyCreatorUpdateForm(),
    title: 'Sunday workshop',
    body: 'A free gathering.',
    externalUrl: 'https://example.com/workshop',
    ...patch,
  };
}

function listPage(patch: Partial<CreatorUpdateListPage> = {}): CreatorUpdateListPage {
  return {
    results: [record()],
    totalCount: 1,
    currentPage: 1,
    pageSize: 20,
    hasMore: false,
    ...patch,
  };
}

describe('creator updates access', () => {
  it('opens only when enabled and can_create are boolean true', () => {
    const granted = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: {
        enabled: true,
        can_create: true,
        can_review: false,
        can_publish: false,
        can_publish_as_inigo: false,
      },
    });
    assert.equal(hasCreatorUpdatesStudioAccess(granted), true);
    assert.equal(canPublishCreatorUpdatesAsInigo(granted), false);
    assert.equal(studioHomeView(granted).showCreatorUpdates, true);

    const reviewOnly = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      content_review: { can_review: true, can_publish: true },
      creator_updates: {
        enabled: true,
        can_create: false,
        can_review: true,
        can_publish: true,
        can_publish_as_inigo: true,
      },
    });
    assert.equal(hasCreatorUpdatesStudioAccess(reviewOnly), false);
    assert.equal(hasCreatorUpdatesReviewStudioAccess(reviewOnly), true);
    assert.equal(studioHomeView(reviewOnly).showCreatorUpdates, false);
    assert.equal(studioHomeView(reviewOnly).showCreatorUpdatesReview, true);
    assert.equal(studioHomeView(reviewOnly).showContentManagement, true);

    const missing = access({
      enabled: true,
      capabilities: { recipes: true },
    });
    assert.equal(missing.creatorUpdates.canCreate, false);
    assert.equal(hasCreatorUpdatesStudioAccess(missing), false);

    const unknown = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: { enabled: 'yes', can_create: 1 },
    });
    assert.equal(hasCreatorUpdatesStudioAccess(unknown), false);
  });

  it('does not infer creator access from staff status or other capabilities', () => {
    const recipes = access({
      enabled: true,
      capabilities: { recipes: true, challenges: true, guided_sessions: true },
    });
    assert.equal(studioHomeView(recipes).showCreatorUpdates, false);
    const official = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: {
        enabled: true,
        can_create: true,
        can_review: false,
        can_publish: false,
        can_publish_as_inigo: true,
      },
    });
    assert.equal(canPublishCreatorUpdatesAsInigo(official), true);
  });
});

describe('creator updates navigation', () => {
  it('falls back when Updates is requested without creator access', () => {
    const sessions = access({
      enabled: true,
      capabilities: { guided_sessions: true },
    });
    assert.equal(resolveStudioHomeTab('updates', sessions), 'create');
    const updatesOnly = access({
      enabled: true,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      creator_updates: {
        enabled: true,
        can_create: true,
        can_review: false,
        can_publish: false,
        can_publish_as_inigo: false,
      },
    });
    assert.equal(studioHomeView(updatesOnly).showNeutralEmpty, false);
    assert.equal(resolveStudioHomeTab(null, updatesOnly), 'create');
    assert.equal(resolveStudioHomeTab('updates', updatesOnly), 'updates');
    assert.equal(studioHomeHref('updates'), '/studio?tab=updates');
    assert.equal(CREATOR_UPDATES_NEW_HREF, '/studio/updates/new');
  });
});

describe('creator updates contract and form', () => {
  it('parses list and detail payloads from the confirmed contract', () => {
    const parsed = parseCreatorUpdateRecord(SAMPLE);
    assert.ok(parsed);
    assert.equal(parsed.kind, 'invitation');
    assert.equal(parsed.updatedAt, SAMPLE.updated_at);
    assert.equal(parsed.permittedActions.upload_image, true);
    const page = parseCreatorUpdateListPage({
      results: [SAMPLE],
      total_count: 1,
      current_page: 1,
      page_size: 20,
      has_more: false,
    });
    assert.equal(page?.results.length, 1);
    assert.equal(
      creatorUpdateListRequestPath({ filter: 'pending_review', page: 2, pageSize: 20 }),
      '/api/studio/creator-updates/?page=2&page_size=20&status=pending_review',
    );
  });

  it('hides promotion for community messages and keeps default promotion unset', () => {
    const message = validateCreatorUpdateForm(
      form({
        kind: 'community_message',
        title: 'Hello',
        body: 'Body',
        externalUrl: '',
        expiresDate: '',
      }),
      { requireComplete: true, now: Date.parse('2026-12-25T10:00:00Z') },
    );
    assert.deepEqual(message, []);
    const payload = buildCreatorUpdateWritePayload(form());
    assert.equal(payload.expires_at, null);
    assert.equal(payload.promotion_ends_at, null);
    assert.equal('publisher' in payload, false);
    assert.equal('publisher_id' in payload, false);
  });

  it('sends official publishing only as publisher inigo', () => {
    const payload = buildCreatorUpdateWritePayload(
      form({
        kind: 'community_message',
        title: 'Official',
        body: 'From Inigo',
        externalUrl: '',
        publisher: 'inigo',
      }),
      { allowOfficialPublisher: true },
    );
    assert.equal(payload.publisher, 'inigo');
    const personal = buildCreatorUpdateWritePayload(
      form({
        kind: 'community_message',
        title: 'Official',
        body: 'From Inigo',
        externalUrl: '',
        publisher: 'inigo',
      }),
      { allowOfficialPublisher: false },
    );
    assert.equal('publisher' in personal, false);
  });

  it('treats selected calendar dates as inclusive Jerusalem midnights, including DST', () => {
    assert.equal(exclusiveEndIsoForInclusiveDate('2026-03-26'), '2026-03-27T00:00:00+02:00');
    assert.equal(exclusiveEndIsoForInclusiveDate('2026-03-27'), '2026-03-28T00:00:00+03:00');
    assert.equal(exclusiveEndIsoForInclusiveDate('2026-10-24'), '2026-10-25T00:00:00+03:00');
    assert.equal(exclusiveEndIsoForInclusiveDate('2026-10-25'), '2026-10-26T00:00:00+02:00');
    assert.equal(inclusiveDateFromExclusiveEnd('2027-01-20T00:00:00+02:00'), '2027-01-19');
    const dated = buildCreatorUpdateWritePayload(
      form({ relevanceMode: 'until_date', expiresDate: '2027-02-01' }),
    );
    assert.equal(dated.expires_at, '2027-02-02T00:00:00+02:00');
    assert.equal(dated.promotion_ends_at, null);
  });

  it('validates required fields, https links, and invitation relevance dates', () => {
    const issues = validateCreatorUpdateForm(
      form({
        title: '',
        body: '',
        externalUrl: 'http://example.com',
        relevanceMode: 'until_date',
        expiresDate: '',
      }),
      { requireComplete: true, now: Date.parse('2026-12-25T10:00:00Z') },
    );
    assert.equal(issues.includes('titleRequired'), true);
    assert.equal(issues.includes('bodyRequired'), true);
    assert.equal(issues.includes('urlInvalid'), true);
    assert.equal(issues.includes('expiresDateMissing'), true);
  });

  it('locks kind after first publication and uses permitted actions rather than status alone', () => {
    assert.equal(creatorUpdateKindLocked(record()), false);
    assert.equal(creatorUpdateKindLocked(record({ publishedAt: '2026-12-20T10:00:00+00:00' })), true);
    const publishedPending = record({
      status: 'pending_review',
      publishedAt: '2026-12-20T10:00:00+00:00',
      publiclyAvailable: true,
      permittedActions: {
        edit: false,
        submit: false,
        delete: false,
        withdraw: true,
        end_promotion: true,
        upload_image: false,
        upload_video: false,
        remove_video: false,
        retry_video: false,
      },
    });
    assert.equal(creatorUpdatePendingLiveEdit(publishedPending), true);
    assert.equal(publishedPending.permittedActions.edit, false);
  });

  it('reads invitation relevance from expiration, not from a stored promotion deadline', () => {
    const saved = formFromCreatorUpdate(record());
    assert.equal(saved.relevanceMode, 'until_date');
    assert.equal(saved.expiresDate, '2027-02-01');
    assert.equal(saved.legacyPromotionEndsAt, '2027-01-20T00:00:00+02:00');
    const open = formFromCreatorUpdate(record({ expiresAt: null, promotionEndsAt: null }));
    assert.equal(open.relevanceMode, 'open');
    assert.equal(open.expiresDate, '');
  });
});

describe('creator updates invitation relevance policy', () => {
  it('leaves promotion unset when an invitation has no expiration', () => {
    const payload = buildCreatorUpdateWritePayload(form({ relevanceMode: 'open', expiresDate: '' }));
    assert.equal(payload.expires_at, null);
    assert.equal(payload.promotion_ends_at, null);
  });

  it('sends expiration before 30 days without inventing a client promotion deadline', () => {
    const payload = buildCreatorUpdateWritePayload(
      form({ relevanceMode: 'until_date', expiresDate: '2027-01-08' }),
    );
    assert.equal(payload.expires_at, exclusiveEndIsoForInclusiveDate('2027-01-08'));
    assert.equal(payload.promotion_ends_at, null);
  });

  it('sends expiration after 30 days without inventing a client promotion deadline', () => {
    const payload = buildCreatorUpdateWritePayload(
      form({ relevanceMode: 'until_date', expiresDate: '2027-03-01' }),
    );
    assert.equal(payload.expires_at, exclusiveEndIsoForInclusiveDate('2027-03-01'));
    assert.equal(payload.promotion_ends_at, null);
  });

  it('keeps community messages free of promotion settings', () => {
    const payload = buildCreatorUpdateWritePayload(
      form({
        kind: 'community_message',
        expiresDate: '2027-02-01',
        relevanceMode: 'until_date',
        legacyPromotionEndsAt: '2027-01-20T00:00:00+02:00',
      }),
    );
    assert.equal(payload.expires_at, '2027-02-02T00:00:00+02:00');
    assert.equal(payload.promotion_ends_at, null);
  });

  it('preserves previously saved custom promotion on existing drafts', () => {
    const draft = record({ publishedAt: null });
    const unchanged = buildCreatorUpdateWritePayload(formFromCreatorUpdate(draft), { record: draft });
    assert.equal(unchanged.promotion_ends_at, draft.promotionEndsAt);
    const changed = buildCreatorUpdateWritePayload(
      { ...formFromCreatorUpdate(draft), expiresDate: '2027-03-01' },
      { record: draft },
    );
    assert.equal(changed.expires_at, exclusiveEndIsoForInclusiveDate('2027-03-01'));
    assert.equal(changed.promotion_ends_at, draft.promotionEndsAt);
  });

  it('never restarts or extends promotion when editing an existing publication', () => {
    const published = record({
      status: 'published',
      publishedAt: '2026-12-20T10:00:00+00:00',
      promotionEndsAt: '2027-01-19T00:00:00+02:00',
      expiresAt: '2027-02-02T00:00:00+02:00',
    });
    const edited = buildCreatorUpdateWritePayload(
      { ...formFromCreatorUpdate(published), title: 'Updated workshop' },
      { record: published },
    );
    assert.equal('promotion_ends_at' in edited, false);
    const laterExpiry = buildCreatorUpdateWritePayload(
      { ...formFromCreatorUpdate(published), relevanceMode: 'until_date', expiresDate: '2027-04-01' },
      { record: published },
    );
    assert.equal('promotion_ends_at' in laterExpiry, false);
    const earlierExpiry = buildCreatorUpdateWritePayload(
      { ...formFromCreatorUpdate(published), relevanceMode: 'until_date', expiresDate: '2027-01-05' },
      { record: published },
    );
    assert.equal(earlierExpiry.expires_at, exclusiveEndIsoForInclusiveDate('2027-01-05'));
    assert.equal('promotion_ends_at' in earlierExpiry, false);
  });

  it('keeps a previously ended promotion deadline on later edits', () => {
    const ended = record({
      status: 'published',
      publishedAt: '2026-11-01T10:00:00+00:00',
      promotionEndsAt: '2026-12-01T00:00:00+02:00',
      promotionEndedAt: '2026-11-20T10:00:00+00:00',
      expiresAt: null,
    });
    assert.equal(
      creatorUpdateWritePromotionEndsAt(formFromCreatorUpdate(ended), ended),
      ended.promotionEndsAt,
    );
    const payload = buildCreatorUpdateWritePayload(formFromCreatorUpdate(ended), { record: ended });
    assert.equal('promotion_ends_at' in payload, false);
    assert.equal('promotion_ended_at' in payload, false);
  });
});

describe('creator update preview identity', () => {
  it('reads public bootstrap name and https photo, and never uses email', () => {
    const identity = parseStudioCreatorIdentity({
      user: {
        email: 'creator@example.com',
        public_display_name: 'אסף גדסי',
        first_name: 'Asaf',
        last_name: 'Gadassi',
        profile_image: 'https://cdn.example.com/a.png',
      },
    });
    assert.deepEqual(identity, {
      publicDisplayName: 'אסף גדסי',
      profileImageUrl: 'https://cdn.example.com/a.png',
    });
    assert.equal(
      parseStudioCreatorIdentity({
        user: {
          email: 'creator@example.com',
          public_display_name: 'creator@example.com',
          first_name: 'Maya',
          last_name: 'Cohen',
          profile_image: '',
        },
      }).publicDisplayName,
      'Maya Cohen',
    );
    assert.equal(
      parseStudioCreatorIdentity({
        user: {
          email: 'creator@example.com',
          public_display_name: '',
          first_name: '',
          last_name: '',
          profile_image: 'http://cdn.example.com/a.png',
        },
      }).profileImageUrl,
      null,
    );
    assert.equal(
      creatorUpdatePreviewDisplayName({
        official: false,
        officialLabel: 'Inigo',
        bootstrapName: '',
        authDisplayName: 'creator@example.com',
        authEmail: 'creator@example.com',
        fallback: 'הפרופיל שלי',
      }),
      'הפרופיל שלי',
    );
    assert.equal(
      creatorUpdatePreviewDisplayName({
        official: true,
        officialLabel: 'איניגו',
        bootstrapName: 'Maya Cohen',
        fallback: 'הפרופיל שלי',
      }),
      'איניגו',
    );
    assert.equal(
      creatorUpdatePreviewPhotoUrl({
        official: true,
        bootstrapPhotoUrl: 'https://cdn.example.com/a.png',
      }),
      null,
    );
    assert.equal(
      creatorUpdatePreviewPhotoUrl({
        official: false,
        bootstrapPhotoUrl: 'https://cdn.example.com/a.png',
        authPhotoUrl: 'https://lh3.googleusercontent.com/a',
      }),
      'https://cdn.example.com/a.png',
    );
  });
});

describe('creator updates list presentation and cache', () => {
  it('shows remaining, not-started, and ended promotion from server flags', () => {
    assert.deepEqual(creatorUpdatePromotionDisplay(record()), { kind: 'none' });
    assert.deepEqual(
      creatorUpdatePromotionDisplay(record({ status: 'pending_review' })),
      { kind: 'not_started' },
    );
    const live = record({
      status: 'published',
      publishedAt: '2026-12-01T10:00:00+00:00',
      promotionEligible: true,
      approved: {
        title: 'Sunday workshop',
        body: 'A free gathering.',
        imageUrl: null,
        video: null,
        externalUrl: null,
        expiresAt: null,
        promotionEndsAt: '2026-12-31T00:00:00+02:00',
      },
    });
    const remaining = creatorUpdatePromotionDisplay(live, Date.parse('2026-12-13T10:00:00Z'));
    assert.equal(remaining.kind, 'remaining');
    if (remaining.kind === 'remaining') assert.equal(remaining.days, 18);
    const ended = creatorUpdatePromotionDisplay(
      record({
        status: 'published',
        publishedAt: '2026-11-01T10:00:00+00:00',
        promotionEndedAt: '2026-12-01T10:00:00+00:00',
        promotionEligible: false,
      }),
    );
    assert.deepEqual(ended, { kind: 'ended' });
  });

  it('deduplicates list loads, isolates accounts, and invalidates after mutations', async () => {
    const cache = createCreatorUpdateListCache({ now: () => 1_000, freshnessMs: 5 * 60 * 1000 });
    let fetches = 0;
    const query = { filter: 'all' as const, page: 1, pageSize: 20 };
    const load = () =>
      cache.load({
        userId: 'a',
        query,
        fetch: async () => {
          fetches += 1;
          return listPage();
        },
      });
    const [first, second] = await Promise.all([load(), load()]);
    assert.equal(fetches, 1);
    assert.equal(first.results[0]?.id, second.results[0]?.id);
    cache.invalidateAccount('a');
    await load();
    assert.equal(fetches, 2);
    cache.isolateAccount('b');
    assert.equal(cache.read('b', query), null);
    assert.equal(cache.read('a', query), null);
  });
});

describe('creator updates studio wiring', () => {
  it('keeps Hebrew and English creator copy and does not request lists on ordinary entry', () => {
    const he = JSON.parse(readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8')) as {
      home: Record<string, string>;
      create: Record<string, string>;
      updates: Record<string, string>;
    };
    const en = JSON.parse(readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8')) as {
      home: Record<string, string>;
      create: Record<string, string>;
      updates: Record<string, string>;
    };
    assert.equal(he.home.tabUpdates, 'העדכונים שלי');
    assert.equal(he.create.communityUpdateTitle, 'עדכון לקהילה');
    assert.equal(
      he.create.communityUpdateDesc,
      'שתפו מסר, הזמינו למפגש או ספרו על משהו חדש שאתם יוצרים.',
    );
    assert.equal(he.updates.kindMessage, 'מסר לקהילה');
    assert.equal(he.updates.kindInvitation, 'הזמנה');
    assert.equal(he.updates.relevanceHeading, 'עד מתי ההזמנה רלוונטית?');
    assert.equal(he.updates.relevanceOpen, 'ללא תאריך סיום');
    assert.equal(he.updates.relevanceUntil, 'עד לתאריך מסוים');
    assert.equal(he.updates.additionalOptions, 'אפשרויות נוספות');
    assert.equal(en.updates.relevanceHeading, 'How long is this invitation relevant?');
    assert.equal(en.updates.relevanceOpen, 'No end date');
    assert.equal(he.updates.submitAction, 'שליחה לאישור');
    assert.equal(he.updates.saveDraft, 'שמירת טיוטה');
    assert.equal(he.updates.previewHeading, 'תצוגה מקדימה');
    assert.equal(he.updates.previewCta, 'לפרטים נוספים');
    assert.equal(he.updates.submitConfirmTitle, 'העדכון נשלח לאישור.');
    assert.equal(en.home.tabUpdates, 'My Updates');
    assert.equal(en.create.communityUpdateTitle, 'Community Update');
    assert.equal(en.updates.submitAction, 'Submit for review');
    assert.equal(he.updates.kindMessageHelp, 'מסר אישי, מחשבה או ידע שיופיעו בפיד הקהילה.');
    assert.equal(
      he.updates.kindInvitationHelp,
      'הזמנה למפגש, סדנה, שירות או מוצר שתוכל להופיע גם בקרוסלת ההזמנות בקהילה.',
    );
    assert.equal(he.updates.addImage, 'הוספת תמונה');
    assert.equal(he.updates.replaceImage, 'החלפת תמונה');
    assert.equal(he.updates.removeImage, 'הסרת תמונה');
    assert.equal(he.updates.externalUrlLabel, 'קישור חיצוני (אופציונלי)');
    assert.equal(he.updates.externalUrlPlaceholder, 'https://');
    assert.equal(
      he.updates.relevanceOpenHelp,
      'ההזמנה תוכל להופיע בקרוסלת ההזמנות למשך 30 ימים ותישאר בפיד הקהילה.',
    );
    assert.equal(
      he.updates.relevanceUntilHelp,
      'ההזמנה תוכל להופיע בקרוסלת ההזמנות למשך עד 30 ימים ותוסר מהקהילה בתום התאריך שנבחר.',
    );
    assert.equal(
      en.updates.kindMessageHelp,
      'A personal note, thought, or teaching that will appear in the community feed.',
    );
    assert.equal(en.updates.replaceImage, 'Replace image');
    assert.equal(en.updates.externalUrlPlaceholder, 'https://');

    const home = readFileSync(join(process.cwd(), 'src/components/studio/CreatorHome.tsx'), 'utf8');
    assert.match(home, /MyCreatorUpdates active/);
    assert.equal(home.includes('listCreatorUpdates'), false);
    const createSection = home.slice(
      home.indexOf('studio-create-heading'),
      home.indexOf('studio-manage-heading'),
    );
    assert.match(createSection, /communityUpdateTitle/);
    assert.equal(createSection.includes('MyCreatorUpdates'), false);

    const editor = readFileSync(
      join(process.cwd(), 'src/components/studio/updates/CreatorUpdateEditor.tsx'),
      'utf8',
    );
    assert.equal(editor.includes('publisher_id'), false);
    assert.equal(editor.includes('owner_user_id'), false);
    assert.match(editor, /expected_updated_at/);
    assert.match(editor, /uploadCreatorUpdateImage/);
    assert.match(editor, /submitCreatorUpdate/);
    assert.match(editor, /creatorUpdateEditorPreviewIdentity/);
    assert.match(editor, /creatorIdentity/);
    assert.match(editor, /replaceImage/);
    assert.match(editor, /rel="noopener noreferrer"/);
    assert.equal(editor.includes('promotionDefaultHelp'), false);
    assert.equal(editor.includes('promotionMode'), false);
    assert.match(editor, /relevanceHeading/);
    assert.match(editor, /role="radiogroup"/);
    assert.equal(editor.includes('fetch('), false);
    assert.equal(editor.includes('promotionHeading'), false);
    const typingBlock = editor.slice(editor.indexOf('patchValues'), editor.indexOf('onKind'));
    assert.equal(typingBlock.includes('fetch('), false);
    assert.equal(typingBlock.includes('getCreatorUpdate'), false);

    const preview = readFileSync(
      join(process.cwd(), 'src/components/studio/updates/CreatorUpdatePreview.tsx'),
      'utf8',
    );
    assert.equal(preview.includes('FallbackThumb'), false);
    assert.equal(preview.includes('image--empty'), false);
    assert.match(preview, /imageSrc \?/);
    assert.equal(preview.includes('fetch('), false);

    const css = readFileSync(join(process.cwd(), 'src/app/studio/studio.css'), 'utf8');
    assert.match(css, /studio-update-preview__image[\s\S]*object-fit:\s*contain/);
    assert.equal(css.includes('object-fit: cover;\n  border-radius: 0.8rem;\n  margin: 0.8rem 0;'), false);
    assert.match(css, /studio-update-editor__preview-desktop[\s\S]*position:\s*sticky/);
    assert.match(css, /max-height:\s*calc\(100vh - 2rem\)/);

    const list = readFileSync(
      join(process.cwd(), 'src/components/studio/updates/MyCreatorUpdates.tsx'),
      'utf8',
    );
    assert.match(list, /permittedActions/);
    assert.match(list, /loading="lazy"/);
    assert.equal(list.includes('setInterval'), false);
    assert.equal(list.includes('addEventListener(\'focus\''), false);

    const api = readFileSync(join(process.cwd(), 'src/lib/api/studioCreatorUpdates.ts'), 'utf8');
    assert.match(api, /\/api\/studio\/creator-updates\//);
    assert.match(api, /formData.set\('image'/);
    assert.equal(api.includes('publisher_id'), false);
  });
});
