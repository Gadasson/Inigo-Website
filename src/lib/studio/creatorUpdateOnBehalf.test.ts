import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  canCreateCreatorUpdatesOnBehalf,
  canPublishCreatorUpdatesAsInigo,
  hasCreatorUpdatesStudioAccess,
  parseStudioAccess,
  parsedStudioAccessEqual,
} from '@/lib/api/studioBootstrap';
import {
  createCreatorUpdatePublisherCache,
} from '@/lib/studio/creatorUpdatePublisherCache';
import {
  buildCreatorUpdateWritePayload,
  creatorUpdateCreatedOnBehalf,
  creatorUpdateEditorPreviewIdentity,
  creatorUpdateFailureMessageKey,
  creatorUpdateOperatorIdentity,
  creatorUpdatePatchPayload,
  creatorUpdatePublisherSearchRequestPath,
  creatorUpdatePublisherSearchShouldLoad,
  defaultCreatorUpdatePublisher,
  emptyCreatorUpdateForm,
  parseCreatorUpdatePublisherSearchPage,
  parseCreatorUpdateRecord,
  validateCreatorUpdateForm,
  type CreatorUpdateFormValues,
  type CreatorUpdatePublisherSearchPage,
} from '@/lib/studio/creatorUpdate';
import { parseCreatorUpdatePublisherIdentity } from '@/lib/studio/creatorUpdateReview';
import { studioHomeView } from '@/lib/studio/studioAreas';
import { studioNavigationItemIds } from '@/lib/studio/studioNavigation';

function access(studio_access: Record<string, unknown>) {
  return parseStudioAccess({ studio_access });
}

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

function form(patch: Partial<CreatorUpdateFormValues> = {}): CreatorUpdateFormValues {
  return {
    ...emptyCreatorUpdateForm(),
    title: 'Sunday workshop',
    body: 'A free gathering.',
    ...patch,
  };
}

const SEARCH_PAGE: CreatorUpdatePublisherSearchPage = {
  publishers: [
    {
      userId: 9,
      displayName: 'Noa Lee',
      avatarUrl: 'https://cdn.example.com/noa.jpg',
    },
  ],
  limit: 20,
  offset: 0,
  count: 1,
};

const ON_BEHALF_RECORD = {
  id: 21,
  kind: 'community_message',
  status: 'draft',
  publisher_id: 9,
  created_by_id: 3,
  publisher_display_name: 'Noa Lee',
  publisher_avatar_url: 'https://cdn.example.com/noa.jpg',
  world_signal_id: null,
  title: 'On behalf note',
  body: 'Written for the creator.',
  image_url: null,
  external_url: null,
  expires_at: null,
  promotion_ends_at: null,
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

describe('creator updates on-behalf authorization', () => {
  it('opens creator UI only from explicit can_create or can_create_on_behalf', () => {
    const operator = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: {
        enabled: true,
        can_create: false,
        can_review: false,
        can_publish: false,
        can_publish_as_inigo: false,
        can_create_on_behalf: true,
      },
    });
    assert.equal(canCreateCreatorUpdatesOnBehalf(operator), true);
    assert.equal(hasCreatorUpdatesStudioAccess(operator), true);
    assert.equal(studioHomeView(operator).showCreatorUpdates, true);
    assert.equal(studioHomeView(operator).creatorUpdates.canCreate, false);
    assert.equal(studioHomeView(operator).creatorUpdates.canCreateOnBehalf, true);
    assert.equal(studioNavigationItemIds(operator).includes('updates'), true);

    const personal = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: {
        enabled: true,
        can_create: true,
        can_create_on_behalf: false,
      },
    });
    assert.equal(canCreateCreatorUpdatesOnBehalf(personal), false);
    assert.equal(hasCreatorUpdatesStudioAccess(personal), true);

    const missing = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: { enabled: true, can_create: true },
    });
    assert.equal(missing.creatorUpdates.canCreateOnBehalf, false);
    assert.equal(canCreateCreatorUpdatesOnBehalf(missing), false);

    const unknown = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: { enabled: true, can_create_on_behalf: 'yes' },
    });
    assert.equal(canCreateCreatorUpdatesOnBehalf(unknown), false);
    assert.equal(hasCreatorUpdatesStudioAccess(unknown), false);
  });

  it('does not infer on-behalf access from staff status, review, or Inigo publishing', () => {
    const staff = access({
      enabled: true,
      is_studio_creator: true,
      capabilities: { guided_sessions: true, recipes: true },
    });
    assert.equal(canCreateCreatorUpdatesOnBehalf(staff), false);

    const reviewOnly = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: {
        enabled: true,
        can_create: false,
        can_review: true,
        can_publish: true,
        can_publish_as_inigo: true,
        can_create_on_behalf: false,
      },
    });
    assert.equal(hasCreatorUpdatesStudioAccess(reviewOnly), false);
    assert.equal(canPublishCreatorUpdatesAsInigo(reviewOnly), false);

    const official = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: {
        enabled: true,
        can_create: true,
        can_publish_as_inigo: true,
      },
    });
    assert.equal(canPublishCreatorUpdatesAsInigo(official), true);
    assert.equal(canCreateCreatorUpdatesOnBehalf(official), false);
  });

  it('treats a later on-behalf grant as a different bootstrap snapshot', () => {
    const before = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: { enabled: true, can_create: true, can_create_on_behalf: false },
    });
    const after = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      creator_updates: { enabled: true, can_create: true, can_create_on_behalf: true },
    });
    assert.equal(parsedStudioAccessEqual(before, after), false);
  });
});

describe('creator updates on-behalf publisher contract', () => {
  it('parses publisher search rows and keeps the confirmed request path', () => {
    const parsed = parseCreatorUpdatePublisherSearchPage({
      publishers: [
        {
          user_id: 9,
          display_name: 'Noa Lee',
          avatar_url: 'https://cdn.example.com/noa.jpg',
        },
        { user_id: 10, display_name: 'hidden@example.com', avatar_url: 'ftp://bad' },
      ],
      limit: 20,
      offset: 0,
      count: 2,
    });
    assert.equal(parsed?.publishers[0]?.displayName, 'Noa Lee');
    assert.equal(parsed?.publishers[0]?.avatarUrl, 'https://cdn.example.com/noa.jpg');
    assert.equal(parsed?.publishers[1]?.displayName, '');
    assert.equal(parsed?.publishers[1]?.avatarUrl, null);
    assert.equal(
      creatorUpdatePublisherSearchRequestPath({ q: 'Noa', limit: 20, offset: 0 }),
      '/api/studio/creator-updates/publishers/?q=Noa&limit=20&offset=0',
    );
    assert.equal(
      creatorUpdatePublisherSearchRequestPath({ q: '', limit: 20, offset: 0 }),
      '/api/studio/creator-updates/publishers/?q=&limit=20&offset=0',
    );
  });

  it('sends on-behalf create fields only when explicitly allowed', () => {
    const selected = form({
      publisher: 'on_behalf',
      publisherUserId: 9,
      publisherDisplayName: 'Noa Lee',
      publisherAvatarUrl: 'https://cdn.example.com/noa.jpg',
    });
    const payload = buildCreatorUpdateWritePayload(selected, { allowOnBehalfPublisher: true });
    assert.equal(payload.publisher, 'on_behalf');
    assert.equal(payload.publisher_user_id, 9);
    assert.equal('publisher_id' in payload, false);

    const denied = buildCreatorUpdateWritePayload(selected, { allowOnBehalfPublisher: false });
    assert.equal('publisher' in denied, false);
    assert.equal('publisher_user_id' in denied, false);

    const personal = buildCreatorUpdateWritePayload(form(), { allowOnBehalfPublisher: true });
    assert.equal('publisher' in personal, false);
    assert.equal('publisher_user_id' in personal, false);

    const official = buildCreatorUpdateWritePayload(form({ publisher: 'inigo' }), {
      allowOfficialPublisher: true,
    });
    assert.equal(official.publisher, 'inigo');
    assert.equal('publisher_user_id' in official, false);

    const patch = buildCreatorUpdateWritePayload(selected, {
      allowOnBehalfPublisher: true,
      expectedUpdatedAt: '2026-12-25T10:00:00+00:00',
    });
    assert.equal('publisher' in patch, false);
    assert.equal('publisher_user_id' in patch, false);
    const stripped = creatorUpdatePatchPayload({
      ...payload,
      expected_updated_at: '2026-12-25T10:00:00+00:00',
    });
    assert.equal('publisher' in stripped, false);
    assert.equal('publisher_user_id' in stripped, false);
  });

  it('requires a selected creator before creating on behalf of someone else', () => {
    const issues = validateCreatorUpdateForm(
      form({ publisher: 'on_behalf', publisherUserId: null }),
      { requireComplete: false, requirePublisher: true },
    );
    assert.deepEqual(issues, ['publisherRequired']);
    assert.deepEqual(
      validateCreatorUpdateForm(form({ publisher: null }), {
        requireComplete: false,
        requirePublisher: true,
      }),
      ['publisherRequired'],
    );
    assert.deepEqual(
      validateCreatorUpdateForm(form({ publisher: 'self' }), {
        requireComplete: true,
        requirePublisher: true,
        now: Date.parse('2026-12-25T10:00:00Z'),
      }),
      [],
    );
  });

  it('defaults personal publishing only when can_create is true and keeps search closed until opened', () => {
    assert.equal(defaultCreatorUpdatePublisher(true), 'self');
    assert.equal(defaultCreatorUpdatePublisher(false), null);
    assert.equal(
      creatorUpdatePublisherSearchShouldLoad({ locked: false, pickerOpen: false }),
      false,
    );
    assert.equal(
      creatorUpdatePublisherSearchShouldLoad({ locked: false, pickerOpen: true }),
      true,
    );
    assert.equal(
      creatorUpdatePublisherSearchShouldLoad({ locked: true, pickerOpen: true }),
      false,
    );

    const unset = creatorUpdateEditorPreviewIdentity({
      publisher: null,
      officialLabel: 'Inigo',
      bootstrapName: 'Operator',
      fallback: 'Publisher',
    });
    assert.equal(unset.name, 'Publisher');
    assert.equal(unset.photoUrl, null);
  });

  it('parses stored publisher identity and ignores missing operator display fields', () => {
    const parsed = parseCreatorUpdateRecord(ON_BEHALF_RECORD);
    assert.ok(parsed);
    assert.equal(parsed.publisherDisplayName, 'Noa Lee');
    assert.equal(parsed.publisherAvatarUrl, 'https://cdn.example.com/noa.jpg');
    assert.equal(creatorUpdateCreatedOnBehalf(parsed), true);
    assert.equal(creatorUpdateOperatorIdentity(parsed), null);

    const withOperator = parseCreatorUpdateRecord({
      ...ON_BEHALF_RECORD,
      created_by_display_name: 'Studio Operator',
      created_by_avatar_url: 'https://cdn.example.com/op.jpg',
    });
    assert.deepEqual(creatorUpdateOperatorIdentity(withOperator), {
      displayName: 'Studio Operator',
      avatarUrl: 'https://cdn.example.com/op.jpg',
    });
  });

  it('updates preview identity immediately for the selected creator and stored publisher', () => {
    const selected = creatorUpdateEditorPreviewIdentity({
      publisher: 'on_behalf',
      selectedName: 'Noa Lee',
      selectedAvatarUrl: 'https://cdn.example.com/noa.jpg',
      officialLabel: 'Inigo',
      bootstrapName: 'Operator',
      fallback: 'Publisher',
    });
    assert.equal(selected.name, 'Noa Lee');
    assert.equal(selected.photoUrl, 'https://cdn.example.com/noa.jpg');

    const stored = parseCreatorUpdateRecord(ON_BEHALF_RECORD);
    const reopened = creatorUpdateEditorPreviewIdentity({
      record: stored,
      publisher: 'self',
      officialLabel: 'Inigo',
      bootstrapName: 'Operator',
      bootstrapPhotoUrl: 'https://cdn.example.com/operator.jpg',
      fallback: 'Publisher',
    });
    assert.equal(reopened.name, 'Noa Lee');
    assert.equal(reopened.photoUrl, 'https://cdn.example.com/noa.jpg');

    const personal = creatorUpdateEditorPreviewIdentity({
      publisher: 'self',
      officialLabel: 'Inigo',
      bootstrapName: 'Maya Cohen',
      fallback: 'My profile',
    });
    assert.equal(personal.name, 'Maya Cohen');
  });

  it('maps revocation and ineligible publisher errors to localized keys', () => {
    assert.equal(
      creatorUpdateFailureMessageKey('creator_updates_on_behalf_forbidden'),
      'errorOnBehalfForbidden',
    );
    assert.equal(creatorUpdateFailureMessageKey('ineligible_publisher'), 'errorPublisherIneligible');
    assert.equal(creatorUpdateFailureMessageKey('invalid_publisher'), 'errorPublisherIneligible');
    assert.equal(creatorUpdateFailureMessageKey('publisher_immutable'), 'publisherLocked');
  });

  it('reads publisher_avatar_url on editorial review payloads', () => {
    const identity = parseCreatorUpdatePublisherIdentity({
      publisher_display_name: 'Noa Lee',
      publisher_avatar_url: 'https://cdn.example.com/noa.jpg',
    });
    assert.equal(identity.displayName, 'Noa Lee');
    assert.equal(identity.photoUrl, 'https://cdn.example.com/noa.jpg');
  });
});

describe('creator updates on-behalf cache and wiring', () => {
  it('deduplicates publisher search and isolates accounts', async () => {
    const cache = createCreatorUpdatePublisherCache({ now: () => 1_700_000_000_000 });
    let fetches = 0;
    const query = { q: '', limit: 20, offset: 0 };
    const load = () =>
      cache.load({
        userId: 'operator-a',
        query,
        fetch: async () => {
          fetches += 1;
          return SEARCH_PAGE;
        },
      });
    const [first, second] = await Promise.all([load(), load()]);
    assert.equal(fetches, 1);
    assert.equal(first.publishers[0]?.userId, second.publishers[0]?.userId);
    cache.isolateAccount('operator-b');
    assert.equal(cache.read('operator-b', query), null);
    assert.equal(cache.read('operator-a', query), null);
  });

  it('keeps ordinary creators on the simplified editor and loads publishers only when the selector opens', () => {
    const editor = source('src/components/studio/updates/CreatorUpdateEditor.tsx');
    const selector = source('src/components/studio/updates/CreatorUpdatePublisherSelector.tsx');
    const hook = source('src/hooks/useCreatorUpdatePublisherSearch.ts');
    const home = source('src/components/studio/CreatorHome.tsx');
    const list = source('src/components/studio/updates/MyCreatorUpdates.tsx');
    const review = source('src/components/studio/updates/CreatorUpdateReviewWorkspace.tsx');
    const he = JSON.parse(source('messages/studio.he.json')) as {
      updates: Record<string, string>;
    };
    const en = JSON.parse(source('messages/studio.en.json')) as {
      updates: Record<string, string>;
    };

    assert.equal(he.updates.publisherLegend, 'פרסום בשם');
    assert.equal(he.updates.publisherSelf, 'הפרופיל שלי');
    assert.equal(en.updates.publisherLegend, 'Publish as');
    assert.equal(en.updates.publisherSelf, 'My profile');
    assert.match(editor, /canCreateCreatorUpdatesOnBehalf/);
    assert.match(editor, /CreatorUpdatePublisherSelector/);
    assert.match(editor, /allowOnBehalfPublisher/);
    assert.match(editor, /publisherLocked/);
    assert.match(editor, /creatorUpdateFailureMessageKey/);
    assert.match(editor, /personalAllowed/);
    assert.match(editor, /defaultCreatorUpdatePublisher/);
    assert.equal(editor.includes("publisher: 'on_behalf'"), false);
    assert.equal(editor.includes('searchCreatorUpdatePublishers'), false);
    assert.match(selector, /useCreatorUpdatePublisherSearch\(searchEnabled\)/);
    assert.match(selector, /useState\(false\)/);
    assert.match(selector, /publisherChoose/);
    assert.match(selector, /creatorUpdatePublisherSearchShouldLoad/);
    assert.equal(
      selector.includes("values.publisher === 'on_behalf' && (!values.publisherUserId || changing)"),
      false,
    );
    assert.match(hook, /creatorUpdatePublisherCache/);
    assert.equal(home.includes('searchCreatorUpdatePublishers'), false);
    assert.equal(home.includes('publishers/'), false);
    assert.match(list, /creatorUpdateCreatedOnBehalf/);
    assert.match(list, /creatorUpdateOperatorIdentity/);
    assert.match(review, /studio-update-review__publisher/);
    assert.match(review, /createdByDisplayName/);
    assert.equal(editor.includes('setInterval'), false);
    assert.equal(selector.includes('setInterval'), false);
    assert.equal(hook.includes('setInterval'), false);
  });
});
