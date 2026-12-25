import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  guidedSessionReassignInstructorPath,
  parseGuidedSessionOnBehalfAccess,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { parseStudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import { classifyOperatorLibrarySession } from '@/lib/studio/guidedSessionOnBehalf';
import {
  applyAuthoritativeReassignmentForm,
  applyAuthoritativeReassignmentSession,
  buildReassignmentPayload,
  currentReassignmentSelection,
  instructorCreditIsLocked,
  instructorDisplayForSession,
  proposedPublicInstructorCredit,
  reassignmentBlockReason,
  reassignmentConfirmationKind,
  reassignmentErrorMessageKey,
  reassignmentOptionsForAccess,
  serverSessionUpdatedAt,
  sessionAllowsInstructorReassignment,
  sessionMediaIsProcessing,
  sessionShowsInstructorReassignmentSection,
} from '@/lib/studio/guidedSessionInstructorReassignment';
import he from '../../../messages/studio.he.json';
import en from '../../../messages/studio.en.json';

const ROOT = join(process.cwd());
const REVISION = '2026-12-25T05:00:00.123456+00:00';
const PRECISE_Z = '2026-12-25T05:00:00.123456Z';

const eligibleAccess = parseGuidedSessionOnBehalfAccess({
  can_create_on_behalf: true,
  can_create_self: true,
});

function draft(overrides: Record<string, unknown> = {}) {
  return parseStudioGuidedSession({
    id: 44,
    session_id: 'morning-breath',
    title: 'Morning breath',
    description: 'Keep this description',
    status: 'draft',
    instructor: 'Studio Operator',
    owner_user_id: 3,
    created_by_user_id: 3,
    guide_id: 8,
    audio_url: 'https://cdn.example.com/audio.mp3',
    video_url: 'https://cdn.example.com/video.mp4',
    thumbnail_url: 'https://cdn.example.com/cover.jpg',
    has_audio: true,
    has_video: true,
    can_reassign_instructor: true,
    reassignment_block_reason: null,
    updated_at: REVISION,
    ...overrides,
  });
}

describe('instructor reassignment eligibility', () => {
  it('allows an eligible existing self draft', () => {
    const session = draft();
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, session), true);
    assert.equal(currentReassignmentSelection(session!).kind, 'self');
  });

  it('hides reassignment on older backends and ordinary creators', () => {
    const olderSession = draft({
      can_reassign_instructor: undefined,
      reassignment_block_reason: undefined,
    });
    assert.equal(olderSession?.can_reassign_instructor, null);
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, olderSession), false);
    assert.equal(sessionShowsInstructorReassignmentSection(eligibleAccess, olderSession), false);

    const ordinary = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        guided_sessions: { can_create_on_behalf: false, can_create_self: true },
      },
    });
    assert.equal(ordinary.guidedSessionOnBehalf.canCreate, false);
    assert.equal(
      sessionAllowsInstructorReassignment(ordinary.guidedSessionOnBehalf, draft()),
      false,
    );
  });

  it('does not infer eligibility from draft status alone', () => {
    const session = draft({ can_reassign_instructor: false, status: 'draft' });
    assert.equal(session?.status, 'draft');
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, session), false);
  });

  it('explains media processing without hiding the instructor section', () => {
    const session = draft({
      can_reassign_instructor: false,
      reassignment_block_reason: 'media_processing',
      video_optimization_status: 'processing',
    });
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, session), false);
    assert.equal(sessionShowsInstructorReassignmentSection(eligibleAccess, session), true);
    assert.equal(sessionMediaIsProcessing(session), true);
    assert.equal(
      en.reassign.mediaProcessing,
      'Instructor changes will become available after processing finishes.',
    );
  });

  it('hides self when the operator cannot create personally', () => {
    assert.deepEqual(reassignmentOptionsForAccess({ canCreateForSelf: false }), [
      'instructor',
      'platform',
    ]);
    assert.deepEqual(reassignmentOptionsForAccess({ canCreateForSelf: true }), [
      'self',
      'instructor',
      'platform',
    ]);
  });
});

describe('instructor reassignment selection', () => {
  it('builds linked, unlinked, platform and self payloads for the dedicated endpoint', () => {
    assert.equal(
      guidedSessionReassignInstructorPath(44),
      '/api/studio/guided-sessions/44/reassign-instructor/',
    );
    assert.deepEqual(
      buildReassignmentPayload(
        {
          kind: 'instructor',
          instructor: {
            guideId: 12,
            displayName: 'Nataly Cohen',
            displayNameEn: 'Nataly Cohen',
            displayNameHe: 'נטלי כהן',
            photoUrl: null,
            slug: 'nataly-cohen',
            distinguishingLabel: 'nataly-cohen',
            ownershipResolution: 'creator_owned',
          },
        },
        REVISION,
      ),
      {
        creation_mode: 'on_behalf',
        instructor_guide_id: 12,
        expected_updated_at: REVISION,
      },
    );
    assert.deepEqual(
      buildReassignmentPayload(
        {
          kind: 'instructor',
          instructor: {
            guideId: 4,
            displayName: 'Legacy Instructor',
            displayNameEn: 'Legacy Instructor',
            displayNameHe: 'מדריך ותיק',
            photoUrl: null,
            slug: 'legacy-platform-guide',
            distinguishingLabel: 'legacy-platform-guide',
            ownershipResolution: 'platform_owned',
          },
        },
        REVISION,
      ),
      { creation_mode: 'on_behalf', instructor_guide_id: 4, expected_updated_at: REVISION },
    );
    assert.deepEqual(buildReassignmentPayload({ kind: 'platform', instructor: null }, REVISION), {
      creation_mode: 'platform',
      expected_updated_at: REVISION,
    });
    assert.deepEqual(buildReassignmentPayload({ kind: 'self', instructor: null }, REVISION), {
      creation_mode: 'self',
      expected_updated_at: REVISION,
    });
    assert.equal(buildReassignmentPayload({ kind: 'self', instructor: null }), null);
  });

  it('keeps the server updated_at string without losing timestamp precision', () => {
    const session = draft({ updated_at: PRECISE_Z });
    assert.equal(serverSessionUpdatedAt(session), PRECISE_Z);
    assert.equal(
      buildReassignmentPayload({ kind: 'self', instructor: null }, serverSessionUpdatedAt(session))
        ?.expected_updated_at,
      PRECISE_Z,
    );
    assert.equal(session?.updated_at, PRECISE_Z);
  });

  it('requires confirmation details and supports cancellation without a payload change', () => {
    assert.equal(
      reassignmentConfirmationKind({
        kind: 'instructor',
        instructor: {
          guideId: 12,
          displayName: 'Nataly',
          displayNameEn: 'Nataly',
          displayNameHe: 'נטלי',
          photoUrl: null,
          slug: 'nataly',
          distinguishingLabel: 'nataly',
          ownershipResolution: 'creator_owned',
        },
      }),
      'linked',
    );
    assert.equal(
      reassignmentConfirmationKind({
        kind: 'instructor',
        instructor: {
          guideId: 4,
          displayName: 'Legacy',
          displayNameEn: 'Legacy',
          displayNameHe: 'ותיק',
          photoUrl: null,
          slug: 'legacy',
          distinguishingLabel: 'legacy',
          ownershipResolution: 'platform_owned',
        },
      }),
      'unlinked',
    );
    assert.equal(
      proposedPublicInstructorCredit({ kind: 'platform', instructor: null }, 'Catalog Credit', 'Me'),
      'Catalog Credit',
    );
    assert.equal(he.reassign.confirmTitle, 'שינוי שיוך התרגול');
    assert.equal(he.reassign.confirmAction, 'אישור שינוי');
    assert.equal(he.reassign.cancel, 'ביטול');
    assert.equal(he.reassign.dialogTitle, 'שינוי מדריך לתרגול');
    assert.equal(en.reassign.changeAction, 'Change instructor');
    assert.match(he.reassign.confirmPlatformCredit, /\{credit\}/);
  });
});

describe('instructor reassignment editor safety', () => {
  it('blocks reassignment when save failed, media is busy, or selection is unchanged', () => {
    const current = { kind: 'self' as const, instructor: null };
    assert.equal(
      reassignmentBlockReason({
        supported: true,
        saveFailed: true,
        mediaBusy: false,
        saving: false,
        current,
        proposed: { kind: 'platform', instructor: null },
        expectedUpdatedAt: REVISION,
      }),
      'saveFailed',
    );
    assert.equal(
      reassignmentBlockReason({
        supported: true,
        saveFailed: false,
        mediaBusy: true,
        saving: false,
        current,
        proposed: { kind: 'platform', instructor: null },
        expectedUpdatedAt: REVISION,
      }),
      'mediaBusy',
    );
    assert.equal(
      reassignmentBlockReason({
        supported: true,
        saveFailed: false,
        mediaBusy: false,
        saving: false,
        current,
        proposed: current,
        expectedUpdatedAt: REVISION,
      }),
      'unchanged',
    );
    assert.equal(
      reassignmentBlockReason({
        supported: false,
        saveFailed: false,
        mediaBusy: false,
        saving: false,
        current,
        proposed: { kind: 'platform', instructor: null },
        expectedUpdatedAt: REVISION,
      }),
      'unsupported',
    );
  });

  it('maps backend error codes for stale, eligibility, media, instructor and capability', () => {
    assert.equal(reassignmentErrorMessageKey('stale_session_revision'), 'staleRevision');
    assert.equal(reassignmentErrorMessageKey('reassignment_not_eligible'), 'notEligible');
    assert.equal(reassignmentErrorMessageKey('media_processing'), 'mediaProcessing');
    assert.equal(reassignmentErrorMessageKey(null, 403), 'permissionLost');
    assert.equal(reassignmentErrorMessageKey('invalid_instructor'), 'invalidInstructor');
    assert.equal(
      reassignmentErrorMessageKey('missing_guided_session_capability'),
      'missingCapability',
    );
  });

  it('uses the returned detail as authoritative editor state and preserves media', () => {
    const previous = draft()!;
    const updated = draft({
      instructor: 'נטלי כהן',
      created_on_behalf: true,
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 12,
      updated_at: '2026-12-25T05:01:00.654321+00:00',
      can_reassign_instructor: true,
      guide: {
        id: 12,
        display_name: 'נטלי כהן',
        type: 'creator',
        slug: 'nataly-cohen',
        profile_image: null,
      },
    })!;
    const authoritative = applyAuthoritativeReassignmentSession(updated);
    assert.equal(authoritative.audio_url, previous.audio_url);
    assert.equal(authoritative.video_url, previous.video_url);
    assert.equal(authoritative.thumbnail_url, previous.thumbnail_url);
    assert.equal(authoritative.id, previous.id);
    assert.equal(authoritative.session_id, previous.session_id);
    assert.equal(authoritative.updated_at, '2026-12-25T05:01:00.654321+00:00');
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, authoritative), true);
    assert.deepEqual(
      applyAuthoritativeReassignmentForm(
        { instructor: 'Studio Operator', title: 'Keep', description: 'Keep this description' },
        authoritative,
      ),
      {
        instructor: 'נטלי כהן',
        title: 'Keep',
        description: 'Keep this description',
      },
    );
  });

  it('classifies library ownership after linked, unlinked, platform and self reassignment', () => {
    const linked = draft({
      instructor: 'נטלי כהן',
      created_on_behalf: true,
      owner_user_id: 9,
      created_by_user_id: 3,
      guide_id: 12,
      ownership_resolution: 'creator_owned',
      guide: {
        id: 12,
        display_name: 'נטלי כהן',
        type: 'creator',
        slug: 'nataly-cohen',
        profile_image: null,
      },
    });
    const unlinked = draft({
      instructor: 'Legacy Instructor',
      created_on_behalf: true,
      owner_user_id: null,
      created_by_user_id: 3,
      guide_id: 4,
      ownership_resolution: 'platform_owned',
      guide: {
        id: 4,
        display_name: 'Legacy Instructor',
        type: 'platform',
        slug: 'legacy-platform-guide',
        profile_image: null,
      },
    });
    const platform = draft({
      instructor: 'Catalog Credit',
      owner_user_id: null,
      created_on_behalf: false,
      guide_id: null,
      ownership_resolution: 'platform_owned',
      guide: { id: null, display_name: 'Catalog Credit', type: 'platform', slug: null, profile_image: null },
    });
    const self = draft({
      instructor: 'Studio Operator',
      created_on_behalf: false,
      owner_user_id: 3,
      created_by_user_id: 3,
      guide_id: 8,
    });
    assert.equal(classifyOperatorLibrarySession(linked!), 'created_on_behalf');
    assert.equal(classifyOperatorLibrarySession(unlinked!), 'created_on_behalf');
    assert.equal(classifyOperatorLibrarySession(platform!), 'platform');
    assert.equal(classifyOperatorLibrarySession(self!), 'mine');
    assert.equal(instructorCreditIsLocked(linked), true);
    assert.equal(instructorCreditIsLocked(platform), false);
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, linked), true);
    assert.equal(sessionAllowsInstructorReassignment(eligibleAccess, platform), true);
  });

  it('shows platform attribution from the server and keeps publication flow separate', () => {
    const session = draft({
      instructor: 'Catalog Credit',
      owner_user_id: null,
      created_on_behalf: false,
      guide_id: null,
      ownership_resolution: 'platform_owned',
      guide: { id: null, display_name: 'Catalog Credit', type: 'platform', slug: null, profile_image: null },
    });
    assert.equal(instructorDisplayForSession(session!, 'Inigo').name, 'Catalog Credit');
    const editor = readFileSync(join(ROOT, 'src/components/studio/GuidedSessionEditor.tsx'), 'utf8');
    const api = readFileSync(join(ROOT, 'src/lib/api/studioGuidedSessionOnBehalf.ts'), 'utf8');
    const dialog = readFileSync(
      join(ROOT, 'src/components/studio/guided-session/GuidedSessionInstructorReassignDialog.tsx'),
      'utf8',
    );
    const workspace = readFileSync(join(ROOT, 'src/components/studio/workspace/CreatorWorkspace.tsx'), 'utf8');
    const section = readFileSync(
      join(ROOT, 'src/components/studio/guided-session/GuidedSessionInstructorSection.tsx'),
      'utf8',
    );
    const css = readFileSync(join(ROOT, 'src/app/studio/studio.css'), 'utf8');
    assert.match(editor, /reassignGuidedSessionInstructor/);
    assert.equal(editor.includes('publishGuidedSession'), false);
    assert.match(editor, /identity=/);
    assert.match(workspace, /identity/);
    assert.equal(workspace.includes('belowTitle'), false);
    assert.match(workspace, /\{identity\}[\s\S]*lastSavedLabel/);
    assert.match(section, /studio-instructor-identity/);
    assert.match(section, /<bdi/);
    assert.equal(section.includes('studio-instructor-section'), false);
    assert.equal(css.includes('.studio-instructor-section'), false);
    assert.match(css, /\.studio-instructor-identity__row \{[\s\S]*justify-content: flex-start/);
    assert.match(api, /reassign-instructor/);
    assert.match(api, /expected_updated_at/);
    assert.equal(api.includes('body.owner_user'), false);
    assert.match(editor, /permissionLost/);
    assert.match(editor, /staleRevision/);
    assert.match(editor, /flushPendingAutosave/);
    assert.match(editor, /serverSessionUpdatedAt/);
    assert.match(editor, /applyAuthoritativeReassignmentSession/);
    assert.match(editor, /mediaProcessing/);
    assert.match(dialog, /confirmPlatformCredit/);
    assert.match(dialog, /currentPublicCredit/);
    assert.match(editor, /notifyGuidedSessionLibraryChanged/);
    const patchType = readFileSync(join(ROOT, 'src/lib/api/studioGuidedSessions.ts'), 'utf8');
    assert.equal(patchType.includes('creation_mode'), false);
    assert.equal(he.reassign.success, 'שיוך המדריך עודכן בהצלחה');
  });
});
