import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS,
  buildOnBehalfCreateFields,
  deriveGuidedSessionOwnership,
  instructorIsUnlinkedGuide,
  instructorSearchQueryPath,
  parseGuidedSessionOnBehalfAccess,
  parsePublicInstructorIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { parseStudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import { parseContentReviewQueueItem } from '@/lib/api/studioContentReview';
import {
  createShouldSendOnBehalfOwnership,
  canCreateGuidedSessionForSelf,
  classifyOperatorLibrarySession,
  defaultLibraryScopeForAccess,
  defaultOwnershipSelection,
  defaultOwnershipSelectionForAccess,
  distinguishingLabelForResult,
  instructorNameForCreate,
  libraryScopesForAccess,
  ownershipSelectionError,
  sessionOwnershipIsLocked,
  shouldShowOnBehalfLibraryFilters,
  shouldShowOwnershipPicker,
} from '@/lib/studio/guidedSessionOnBehalf';
import { contentReviewPracticeLeadName, contentReviewUploaderName } from '@/lib/studio/contentReviewEditor';
import { shouldLoadGuidedSessionsWorkspace, studioHomeView } from '@/lib/studio/studioAreas';
import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';

const ADVERTISED = { can_create_on_behalf: true };

const ROOT = join(process.cwd());

const instructorRow = {
  guide_id: 21,
  slug: 'nataly-cohen',
  display_name_en: 'Nataly Cohen',
  display_name_he: 'נטלי כהן',
  profile_image: 'https://cdn.example.com/nataly.png',
  eligible_for_on_behalf: true,
  email: 'hidden@example.com',
};

describe('guided session on-behalf access', () => {
  it('stays closed unless the server advertises the capability', () => {
    assert.deepEqual(parseGuidedSessionOnBehalfAccess(undefined), EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS);
    assert.equal(parseGuidedSessionOnBehalfAccess({ can_create_on_behalf: false }).canCreate, false);
    assert.equal(
      parseStudioAccess({
        studio_access: {
          enabled: true,
          capabilities: { guided_sessions: true },
        },
      }).guidedSessionOnBehalf.canCreate,
      false,
    );
  });

  it('opens only from the advertised server flag', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: false },
        guided_sessions: ADVERTISED,
      },
    });
    assert.equal(parsed.guidedSessionOnBehalf.canCreate, true);
    assert.equal(shouldShowOwnershipPicker(parsed.guidedSessionOnBehalf), true);
    assert.equal(shouldShowOnBehalfLibraryFilters(parsed.guidedSessionOnBehalf), true);
    assert.equal(shouldLoadGuidedSessionsWorkspace(parsed), true);
    assert.equal(studioHomeView(parsed).showSessionList, true);
    assert.equal(studioHomeView(parsed).areas[0]?.capability, 'guided_sessions');
  });

  it('keeps Studio guided-session routes open for operators without personal creator access', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        is_studio_creator: false,
        capabilities: { guided_sessions: false, challenges: false, recipes: false },
        guided_sessions: { can_create_on_behalf: true, can_create_self: false },
      },
    });
    assert.equal(parsed.enabled, true);
    assert.equal(parsed.capabilities.guided_sessions, false);
    assert.equal(parsed.guidedSessionOnBehalf.canCreate, true);
    assert.equal(parsed.guidedSessionOnBehalf.canCreateSelf, false);
    assert.equal(canCreateGuidedSessionForSelf(parsed.capabilities.guided_sessions, parsed.guidedSessionOnBehalf), false);
    assert.equal(shouldLoadGuidedSessionsWorkspace(parsed), true);
    assert.equal(studioHomeView(parsed).showSessionList, true);
    assert.equal(defaultOwnershipSelectionForAccess({ canCreateForSelf: false }).kind, 'instructor');
    assert.deepEqual(libraryScopesForAccess({ canCreateForSelf: false }), [
      'created_on_behalf',
      'platform',
    ]);
    assert.equal(defaultLibraryScopeForAccess({ canCreateForSelf: false }), 'created_on_behalf');
  });

  it('keeps personal creation and the personal library for operators with both capabilities', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        guided_sessions: { can_create_on_behalf: true, can_create_self: true },
      },
    });
    assert.equal(canCreateGuidedSessionForSelf(parsed.capabilities.guided_sessions, parsed.guidedSessionOnBehalf), true);
    assert.deepEqual(libraryScopesForAccess({ canCreateForSelf: true }), [
      'mine',
      'created_on_behalf',
      'platform',
    ]);
    assert.equal(defaultLibraryScopeForAccess({ canCreateForSelf: true }), 'mine');
  });

  it('leaves ordinary creators on the existing personal workflow', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        guided_sessions: { can_create_on_behalf: false, can_create_self: true },
      },
    });
    assert.equal(parsed.guidedSessionOnBehalf.canCreate, false);
    assert.equal(shouldShowOwnershipPicker(parsed.guidedSessionOnBehalf), false);
    assert.equal(shouldShowOnBehalfLibraryFilters(parsed.guidedSessionOnBehalf), false);
    assert.equal(canCreateGuidedSessionForSelf(parsed.capabilities.guided_sessions, parsed.guidedSessionOnBehalf), true);
  });

  it('does not grant on-behalf creation from content review or staff-like flags', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        content_review: { can_review: true, can_publish: true },
        guided_sessions: { can_create_on_behalf: false },
      },
    });
    assert.equal(parsed.guidedSessionOnBehalf.canCreate, false);
    assert.equal(shouldShowOwnershipPicker(parsed.guidedSessionOnBehalf), false);
  });
});

describe('instructor identity', () => {
  it('keeps only public identifying fields from the guide search contract', () => {
    const parsed = parsePublicInstructorIdentity(instructorRow, 'he');
    assert.deepEqual(parsed, {
      guideId: 21,
      displayName: 'נטלי כהן',
      displayNameEn: 'Nataly Cohen',
      displayNameHe: 'נטלי כהן',
      photoUrl: 'https://cdn.example.com/nataly.png',
      slug: 'nataly-cohen',
      distinguishingLabel: 'nataly-cohen',
      ownershipResolution: null,
    });
  });

  it('keeps eligible unlinked Guides selectable', () => {
    const parsed = parsePublicInstructorIdentity(
      {
        guide_id: 4,
        slug: 'legacy-platform-guide',
        display_name_en: 'Legacy Instructor',
        display_name_he: 'מדריך ותיק',
        profile_image: null,
        eligible_for_on_behalf: true,
        ineligibility_reason: null,
        ownership_resolution: 'platform_owned',
        ownership_explanation:
          'This instructor has no linked Inigo account. The session stays Inigo-owned and keeps this instructor’s public attribution.',
      },
      'he',
    );
    assert.equal(parsed?.guideId, 4);
    assert.equal(parsed?.displayName, 'מדריך ותיק');
    assert.equal(parsed?.ownershipResolution, 'platform_owned');
  });

  it('hides ineligible instructors from selection', () => {
    assert.equal(
      parsePublicInstructorIdentity({
        ...instructorRow,
        eligible_for_on_behalf: false,
        ineligibility_reason: 'missing_linked_account',
      }),
      null,
    );
  });

  it('shows distinguishing labels only for duplicate names', () => {
    const results = [
      {
        guideId: 1,
        displayName: 'Maya',
        displayNameEn: 'Maya',
        displayNameHe: 'מאיה',
        photoUrl: null,
        slug: 'maya-haifa',
        distinguishingLabel: 'maya-haifa',
        ownershipResolution: 'creator_owned' as const,
      },
      {
        guideId: 2,
        displayName: 'Maya',
        displayNameEn: 'Maya',
        displayNameHe: 'מאיה',
        photoUrl: null,
        slug: 'maya-tlv',
        distinguishingLabel: 'maya-tlv',
        ownershipResolution: 'platform_owned' as const,
      },
      {
        guideId: 3,
        displayName: 'Noa',
        displayNameEn: 'Noa',
        displayNameHe: 'נועה',
        photoUrl: null,
        slug: 'noa',
        distinguishingLabel: 'noa',
        ownershipResolution: 'creator_owned' as const,
      },
    ];
    assert.equal(distinguishingLabelForResult(results[0], results), 'maya-haifa');
    assert.equal(distinguishingLabelForResult(results[2], results), null);
  });

  it('keeps missing avatars as null so the initials fallback can render', () => {
    const parsed = parsePublicInstructorIdentity({
      guide_id: 4,
      slug: 'legacy-platform-guide',
      display_name_en: 'Legacy Instructor',
      display_name_he: 'מדריך ותיק',
      profile_image: null,
      eligible_for_on_behalf: true,
      ownership_resolution: 'platform_owned',
    });
    assert.equal(parsed?.photoUrl, null);
    assert.equal(parsed?.slug, 'legacy-platform-guide');
  });
});

describe('creation ownership', () => {
  it('defaults to myself and preserves ordinary create payloads', () => {
    const access = parseGuidedSessionOnBehalfAccess(ADVERTISED);
    assert.equal(defaultOwnershipSelection().kind, 'self');
    assert.equal(createShouldSendOnBehalfOwnership(access, defaultOwnershipSelection()), false);
    assert.equal(
      createShouldSendOnBehalfOwnership(EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS, {
        kind: 'instructor',
        instructor: parsePublicInstructorIdentity(instructorRow),
      }),
      false,
    );
    assert.equal(defaultOwnershipSelectionForAccess({ canCreateForSelf: false }).kind, 'instructor');
  });

  it('never uses the administrator name when another instructor is selected', () => {
    const name = instructorNameForCreate({
      selection: {
        kind: 'instructor',
        instructor: parsePublicInstructorIdentity(instructorRow, 'he'),
      },
      selfInstructorName: 'Studio Admin',
      platformDisplayName: 'Inigo',
    });
    assert.equal(name, 'נטלי כהן');
    assert.notEqual(name, 'Studio Admin');
  });

  it('uses platform creation without fabricating an instructor id', () => {
    assert.equal(
      instructorNameForCreate({
        selection: { kind: 'platform', instructor: null },
        selfInstructorName: 'Studio Admin',
        platformDisplayName: 'Inigo',
      }),
      'Inigo',
    );
    assert.deepEqual(buildOnBehalfCreateFields({ kind: 'platform', instructorGuideId: null }), {
      creation_mode: 'platform',
    });
    assert.equal(buildOnBehalfCreateFields({ kind: 'instructor', instructorGuideId: null }), null);
    assert.deepEqual(buildOnBehalfCreateFields({ kind: 'instructor', instructorGuideId: 21 }), {
      creation_mode: 'on_behalf',
      instructor_guide_id: 21,
    });
  });

  it('requires a server-authorized instructor selection', () => {
    assert.equal(
      ownershipSelectionError({ kind: 'instructor', instructor: null }, true),
      'instructorRequired',
    );
    assert.equal(ownershipSelectionError(defaultOwnershipSelection(), true), null);
  });

  it('locks ownership after the backend creates the draft', () => {
    const session = parseStudioGuidedSession({
      id: 44,
      session_id: 'morning-breath',
      title: 'Morning breath',
      status: 'draft',
      instructor: 'Nataly Cohen',
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 21,
      ownership_resolution: 'creator_owned',
    });
    assert.equal(sessionOwnershipIsLocked(session), true);
    assert.equal(session?.ownership?.kind, 'instructor');
    assert.equal(
      deriveGuidedSessionOwnership({
        owner_user_id: null,
        created_by_user_id: 3,
        guide_id: null,
        ownership_resolution: 'platform_owned',
        created_on_behalf: false,
      })?.kind,
      'platform',
    );
  });

  it('keeps unlinked Guide drafts attributed to the instructor', () => {
    const session = parseStudioGuidedSession({
      id: 901,
      session_id: 'legacy-evening-rest',
      title: 'Evening Rest',
      status: 'draft',
      instructor: 'Legacy Instructor',
      owner_user_id: null,
      created_by_user_id: 44,
      guide_id: 4,
      guide: {
        id: 4,
        display_name: 'Legacy Instructor',
        type: 'platform',
        slug: 'legacy-platform-guide',
        profile_image: null,
      },
      ownership_resolution: 'platform_owned',
      created_on_behalf: true,
    });
    assert.equal(session?.ownership?.kind, 'instructor');
    assert.equal(session?.ownership?.instructor?.displayName, 'Legacy Instructor');
    assert.equal(session?.ownership?.instructor?.slug, 'legacy-platform-guide');
    assert.equal(session?.created_on_behalf, true);
    assert.equal(session?.guide?.type, 'platform');
    assert.equal(session?.ownership?.instructor?.photoUrl, null);
    assert.equal(session?.ownership?.instructor?.ownershipResolution, 'platform_owned');
    assert.equal(instructorIsUnlinkedGuide(session?.ownership?.instructor), true);
    assert.equal(classifyOperatorLibrarySession(session!), 'created_on_behalf');
  });

  it('does not treat guide.type platform as Inigo when a Guide id is present', () => {
    const session = parseStudioGuidedSession({
      id: 902,
      session_id: 'legacy-evening-rest',
      title: 'Evening Rest',
      status: 'draft',
      instructor: 'Legacy Instructor',
      owner_user_id: null,
      created_by_user_id: 44,
      guide_id: 4,
      guide: {
        id: 4,
        display_name: 'Legacy Instructor',
        type: 'platform',
        slug: 'legacy-platform-guide',
        profile_image: null,
      },
      ownership_resolution: 'platform_owned',
      created_on_behalf: true,
    });
    assert.equal(session?.ownership?.kind, 'instructor');
    assert.notEqual(session?.ownership?.kind, 'platform');
  });

  it('classifies explicit Inigo content separately from unlinked instructors', () => {
    const session = parseStudioGuidedSession({
      id: 903,
      session_id: 'inigo-evening-rest',
      title: 'Evening Rest',
      status: 'draft',
      instructor: 'Catalog Credit',
      owner_user_id: null,
      created_by_user_id: 44,
      guide_id: null,
      guide: {
        id: null,
        display_name: 'Inigo',
        type: 'platform',
        slug: null,
        profile_image: null,
      },
      ownership_resolution: 'platform_owned',
      created_on_behalf: false,
    });
    assert.equal(session?.ownership?.kind, 'platform');
    assert.equal(classifyOperatorLibrarySession(session!), 'platform');
  });

  it('reopens a linked instructor draft with the public Guide identity', () => {
    const session = parseStudioGuidedSession({
      id: 44,
      session_id: 'morning-breath',
      title: 'Morning breath',
      status: 'draft',
      instructor: 'Nataly Cohen',
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 21,
      guide: {
        id: 21,
        display_name: 'Nataly Cohen',
        type: 'creator',
        slug: 'nataly-cohen',
        profile_image: 'https://cdn.example.com/nataly.png',
      },
      ownership_resolution: 'creator_owned',
      created_on_behalf: true,
    });
    assert.equal(session?.ownership?.kind, 'instructor');
    assert.equal(session?.ownership?.instructor?.displayName, 'Nataly Cohen');
    assert.equal(session?.ownership?.instructor?.slug, 'nataly-cohen');
    assert.equal(session?.ownership?.instructor?.photoUrl, 'https://cdn.example.com/nataly.png');
    assert.equal(session?.ownership?.instructor?.ownershipResolution, 'creator_owned');
    assert.equal(instructorIsUnlinkedGuide(session?.ownership?.instructor), false);
  });

  it('keeps published and offline on-behalf sessions in the uploaded-for-others library', () => {
    const live = parseStudioGuidedSession({
      id: 51,
      session_id: 'ram',
      title: 'RAM',
      status: 'available',
      is_available: true,
      published_at: '2026-12-01T00:00:00Z',
      instructor: 'Nataly Cohen',
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 21,
      created_on_behalf: true,
    });
    const offline = parseStudioGuidedSession({
      id: 52,
      session_id: 'ram-offline',
      title: 'RAM offline',
      status: 'available',
      is_available: false,
      published_at: '2026-12-01T00:00:00Z',
      instructor: 'Nataly Cohen',
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 21,
      created_on_behalf: true,
    });
    assert.equal(live?.published_at, '2026-12-01T00:00:00Z');
    assert.equal(offline?.is_available, false);
    assert.equal(classifyOperatorLibrarySession(live!), 'created_on_behalf');
    assert.equal(classifyOperatorLibrarySession(offline!), 'created_on_behalf');
    assert.equal(en.sessions.ownershipFilter.created_for_others, 'Practices I uploaded for others');
    assert.equal(he.sessions.librarySearchPlaceholder, 'חיפוש לפי כותרת או מדריך');
    const library = readFileSync(join(ROOT, 'src/components/studio/MyGuidedSessions.tsx'), 'utf8');
    const operatorList = readFileSync(
      join(ROOT, 'src/lib/api/studioGuidedSessionOnBehalf.ts'),
      'utf8',
    );
    assert.match(library, /listGuidedSessionsForOperator\(guidedSessionOnBehalf, token, ownershipScope\)/);
    assert.match(operatorList, /created_on_behalf: 'created_on_behalf'/);
    assert.match(operatorList, /\$\{access.listScopeParam\}=\$\{encodeURIComponent\(advertisedScope\)\}/);
  });
});

describe('personal creator access', () => {
  it('honors advertised can_create_self and falls back for older servers', () => {
    const advertised = parseGuidedSessionOnBehalfAccess({
      can_create_on_behalf: true,
      can_create_self: false,
    });
    assert.equal(advertised.canCreateSelf, false);
    assert.equal(canCreateGuidedSessionForSelf(true, advertised), false);
    assert.equal(
      canCreateGuidedSessionForSelf(
        false,
        parseGuidedSessionOnBehalfAccess({ can_create_on_behalf: true }),
      ),
      false,
    );
    assert.equal(canCreateGuidedSessionForSelf(true, EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS), true);
  });

  it('closes administrative creation after the advertised permission is revoked', () => {
    const revoked = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: false },
        guided_sessions: { can_create_on_behalf: false, can_create_self: false },
      },
    });
    assert.equal(revoked.guidedSessionOnBehalf.canCreate, false);
    assert.equal(shouldShowOwnershipPicker(revoked.guidedSessionOnBehalf), false);
    assert.equal(shouldLoadGuidedSessionsWorkspace(revoked), false);
  });
});

describe('instructor search contract', () => {
  it('builds a query against the confirmed instructors path', () => {
    assert.equal(
      instructorSearchQueryPath('/api/studio/guided-sessions/instructors/', {
        q: 'נועה',
      }),
      '/api/studio/guided-sessions/instructors/?q=%D7%A0%D7%95%D7%A2%D7%94&limit=20&offset=0',
    );
  });
});

describe('localization', () => {
  it('uses the approved Hebrew and English ownership copy', () => {
    assert.equal(en.onBehalf.whoFor, 'Who is this practice for?');
    assert.equal(he.onBehalf.whoFor, 'עבור מי התרגול הזה?');
    assert.equal(en.onBehalf.option.self, 'Myself');
    assert.equal(he.onBehalf.option.self, 'עבורי');
    assert.equal(en.onBehalf.option.instructor, 'Another instructor');
    assert.equal(he.onBehalf.option.instructor, 'עבור מדריך או מדריכה אחרים');
    assert.equal(en.onBehalf.option.platform, 'Inigo');
    assert.equal(he.onBehalf.option.platform, 'עבור איניגו');
    assert.equal(he.onBehalf.selectInstructor, 'בחירת מדריך או מדריכה');
    assert.equal(he.onBehalf.searchPlaceholder, 'חיפוש לפי שם...');
    assert.equal(
      he.onBehalf.instructorAssigned,
      'לאחר הפרסום, התרגול יופיע בפרופיל של {name} ובספריית התרגולים.',
    );
    assert.equal(
      he.onBehalf.instructorAssignedUnlinked,
      'התרגול ישויך ל{name} וינוהל על ידי איניגו.',
    );
    assert.equal(he.publish.publishApproval, 'שליחה לאישור');
    assert.equal(en.publish.publishApproval, 'Submit for approval');
    assert.equal(he.sessions.ownershipFilter.mine, 'התרגולים שלי');
    assert.equal(he.sessions.ownershipFilter.created_for_others, 'תרגולים שהעליתי עבור אחרים');
    assert.equal(he.sessions.ownershipFilter.platform, 'תרגולים של איניגו');
  });
});

describe('content review attribution', () => {
  it('uses instructor_summary when creator is null and keeps the uploader separate', () => {
    const row = parseContentReviewQueueItem({
      id: 901,
      session_id: 'legacy-evening-rest',
      title: 'Evening Rest',
      creator: null,
      instructor_summary: {
        guide_id: 4,
        display_name: 'Legacy Instructor',
        profile_image: null,
        slug: 'legacy-platform-guide',
        instructor: 'Legacy Instructor',
        ownership_resolution: 'platform_owned',
      },
      uploaded_by: {
        user_id: 44,
        display_name: 'Studio Operator',
      },
      review_status: 'pending_review',
    });
    assert.equal(
      contentReviewPracticeLeadName({
        instructor_summary: row?.instructor_summary,
        creator: row?.creator,
      }),
      'Legacy Instructor',
    );
    assert.equal(contentReviewUploaderName({ uploaded_by: row?.uploaded_by }), 'Studio Operator');
    assert.notEqual(
      contentReviewPracticeLeadName({
        instructor_summary: row?.instructor_summary,
        creator: row?.creator,
      }),
      'Studio Operator',
    );
  });
});

describe('production isolation', () => {
  it('keeps fixtures and preview routes out of production Studio pages', () => {
    const files = [
      'src/components/studio/CreateGuidedSessionForm.tsx',
      'src/components/studio/GuidedSessionEditor.tsx',
      'src/components/studio/MyGuidedSessions.tsx',
      'src/app/studio/guided-sessions/new/page.tsx',
    ];
    for (const file of files) {
      const source = readFileSync(join(ROOT, file), 'utf8');
      assert.equal(source.includes('guidedSessionOnBehalfFixtures'), false, file);
      assert.equal(source.includes('studio-on-behalf-preview'), false, file);
      assert.equal(source.includes('ownership_v1'), false, file);
      assert.equal(source.includes('instructor_user_id'), false, file);
    }
  });
});
