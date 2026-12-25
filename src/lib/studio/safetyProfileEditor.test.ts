import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasContentReviewStudioAccess,
  hasSafetyLibraryStudioAccess,
  parseStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  parseContentReviewPermissions,
  parseContentReviewReadiness,
  parseSafetyAssignments,
} from '@/lib/api/studioContentReview';
import {
  StudioApiError,
} from '@/lib/api/studioApiClient';
import {
  parseContentReviewApiFailure,
} from '@/lib/api/studioContentReview';
import { parseSafetyProfileDetail } from '@/lib/api/studioContentReviewSafety';
import {
  assignmentTitle,
  canAssignSafetyProfiles,
  emptySafetyProfileForm,
  formFromProfileDetail,
  formFromVersion,
  isSafetyVersionStatus,
  mergeAttachedProfileIds,
  missingBilingualApprovalFields,
  profileTitle,
  reorderProfileIds,
  safetyFormsEqual,
  safetyGuidanceEmptyLabel,
  safetyGuidanceHeading,
  safetyGuidanceText,
  safetyUsageMessageKey,
  safetyVersionStatusLabelKey,
  toSafetyDraftBody,
} from '@/lib/studio/safetyProfileEditor';
import {
  CONTENT_REVIEW_ISSUE_CODES,
  contentReviewIssueMessageKey,
  contentReviewReadinessSummary,
  isKnownContentReviewIssueCode,
} from '@/lib/studio/contentReviewReadiness';
import {
  CONTENT_REVIEW_STATUS_OPTIONS,
  canConfirmSafetyReview,
  canEditSafetyDrafts,
} from '@/lib/studio/contentReviewEditor';
import { studioHomeView } from '@/lib/studio/studioAreas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('phase 2 permission parsing', () => {
  it('parses can_edit_safety_drafts and opens the safety library for safety-only accounts', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {},
        content_review: {
          can_review: false,
          can_publish: false,
          can_confirm_safety: false,
          can_approve_safety_profiles: false,
          can_edit_safety_drafts: true,
        },
      },
    });
    assert.equal(parsed.contentReview.can_edit_safety_drafts, true);
    assert.equal(hasContentReviewStudioAccess(parsed), false);
    assert.equal(hasSafetyLibraryStudioAccess(parsed), true);
    assert.equal(studioHomeView(parsed).showContentReview, false);
    assert.equal(studioHomeView(parsed).showSafetyProfiles, true);
  });

  it('keeps missing can_edit_safety_drafts closed for older backends', () => {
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
    assert.equal(parsed.contentReview.can_edit_safety_drafts, false);
    assert.equal(hasContentReviewStudioAccess(parsed), true);
    assert.equal(hasSafetyLibraryStudioAccess(parsed), true);
  });

  it('parses updated permitted_actions without inventing grants', () => {
    const permissions = parseContentReviewPermissions({
      can_review: true,
      can_publish: false,
      can_confirm_safety: true,
      can_approve_safety_profiles: false,
      can_edit_safety_drafts: true,
      permitted_actions: {
        assign_safety_profiles: true,
        view_safety_library: true,
        edit_safety_drafts: true,
        approve_safety_profiles: false,
        confirm_safety_review: true,
      },
    });
    assert.equal(permissions.can_edit_safety_drafts, true);
    assert.equal(permissions.permitted_actions.assign_safety_profiles, true);
    assert.equal(permissions.permitted_actions.approve_safety_profiles, false);
    assert.equal(permissions.permitted_actions.publish, false);
  });
});

describe('phase 2 readiness and offline', () => {
  it('includes offline status and previously_published_offline issue code', () => {
    assert.ok(CONTENT_REVIEW_STATUS_OPTIONS.includes('offline'));
    assert.ok(CONTENT_REVIEW_ISSUE_CODES.includes('previously_published_offline'));
    assert.equal(
      contentReviewIssueMessageKey('previously_published_offline'),
      'issues.previously_published_offline',
    );
    assert.equal(isKnownContentReviewIssueCode('previously_published_offline'), true);
  });

  it('maps lifecycle readiness fields and does not treat ready_to_publish as publish permission', () => {
    const readiness = parseContentReviewReadiness({
      ready_to_publish: true,
      editorial_ready: true,
      lifecycle_eligible_for_initial_publication: false,
      eligible_for_initial_publication: false,
      overall_state: 'ready',
      sections: {
        publication: {
          key: 'publication',
          state: 'blocked',
          issues: [
            {
              code: 'previously_published_offline',
              severity: 'blocking',
              message: 'Offline previously published',
            },
          ],
        },
      },
    });
    const summary = contentReviewReadinessSummary(readiness);
    assert.equal(summary.readyToPublish, true);
    assert.equal(summary.editorialReady, true);
    assert.equal(summary.lifecycleEligible, false);
    assert.equal(summary.eligibleForInitialPublication, false);
  });
});

describe('assignment ordering and titles', () => {
  it('parses documented assignment fields and preserves order helpers', () => {
    const assignments = parseSafetyAssignments([
      {
        profile_id: 5,
        profile_code: 'stop_and_rest',
        sort_order: 1,
        has_public_approved_version: true,
        approved_title_en: 'Stop and rest',
        approved_title_he: 'לעצור לנוח',
      },
      {
        profile_id: 3,
        profile_code: 'before_you_practice',
        sort_order: 0,
        has_public_approved_version: true,
        approved_title_en: 'Before you practice',
        approved_title_he: 'לפני התרגול',
      },
    ]);
    assert.equal(assignments[0]?.profile_id, 3);
    assert.equal(assignments[1]?.profile_id, 5);
    assert.equal(assignmentTitle(assignments[0]!, 'he'), 'לפני התרגול');
    assert.equal(assignmentTitle(assignments[1]!, 'en'), 'Stop and rest');
    assert.deepEqual(reorderProfileIds([3, 5, 7], 2, 0), [7, 3, 5]);
  });

  it('rejects undocumented optional naming fields as the primary contract', () => {
    const assignments = parseSafetyAssignments([
      {
        profile_id: 9,
        profile_name: 'Legacy name',
        profile_slug: 'legacy-slug',
        sort_order: 0,
      },
    ]);
    assert.equal(assignments[0]?.profile_code, null);
    assert.equal(assignments[0]?.approved_title_en, null);
    assert.equal(assignments[0]?.has_public_approved_version, null);
    assert.equal(assignmentTitle(assignments[0]!, 'en'), '');
  });
});

describe('phase 2 profile detail contract', () => {
  it('parses full *_content guidance and version_history from the Django detail shape', () => {
    const detail = parseSafetyProfileDetail({
      id: 3,
      code: 'before_you_practice',
      has_approved_version: true,
      has_open_draft: false,
      current_approved_version: {
        id: 8,
        profile_id: 3,
        version: 2,
        status: 'approved',
        display_policy: 'once_per_version',
        requires_acknowledgement: false,
        title_en: 'Before you practice',
        title_he: 'לפני התרגול',
      },
      current_approved_content: {
        id: 8,
        profile_id: 3,
        version: 2,
        status: 'approved',
        display_policy: 'once_per_version',
        requires_acknowledgement: false,
        title_en: 'Before you practice',
        title_he: 'לפני התרגול',
        before_en: 'Sit comfortably.',
        before_he: 'שבו בנוחות.',
        stop_en: 'Stop if dizzy.',
        stop_he: 'עצרו אם יש סחרחורת.',
        after_stop_en: 'Rest.',
        after_stop_he: 'נוחו.',
        urgent_help_en: 'Call for help.',
        urgent_help_he: 'פנו לעזרה.',
        updated_at: '2026-04-01T12:00:00+00:00',
      },
      open_draft_content: null,
      version_history: [
        {
          id: 8,
          profile_id: 3,
          version: 2,
          status: 'approved',
          display_policy: 'once_per_version',
          requires_acknowledgement: false,
          title_en: 'Before you practice',
          title_he: 'לפני התרגול',
        },
      ],
      usage: { guided_active_assignments: 1, unguided_active_assignments: 0, total_active_assignments: 1 },
      permissions: { can_edit_safety_drafts: true },
      display_policies: [{ value: 'once_per_version', description: 'Once' }],
    });
    assert.ok(detail);
    assert.equal(detail!.current_approved_content?.before_en, 'Sit comfortably.');
    assert.equal(detail!.current_approved_content?.before_he, 'שבו בנוחות.');
    assert.equal(detail!.versions.length, 1);
    const form = formFromProfileDetail(detail!);
    assert.equal(form.before_en, 'Sit comfortably.');
    assert.equal(form.stop_he, 'עצרו אם יש סחרחורת.');
  });

  it('refuses to treat title-only summary versions as full editable guidance', () => {
    const detail = parseSafetyProfileDetail({
      id: 3,
      code: 'before_you_practice',
      has_approved_version: true,
      current_approved_version: {
        id: 8,
        profile_id: 3,
        version: 2,
        status: 'approved',
        display_policy: 'once_per_version',
        requires_acknowledgement: false,
        title_en: 'Before you practice',
        title_he: 'לפני התרגול',
      },
      // Missing *_content on purpose — summary alone must not become empty body fields.
      permissions: {},
      usage: { guided_active_assignments: 0, unguided_active_assignments: 0, total_active_assignments: 0 },
    });
    assert.ok(detail);
    assert.equal(detail!.current_approved_content, null);
    assert.equal(detail!.open_draft_content, null);
    const form = formFromProfileDetail(detail!);
    assert.equal(form.before_en, '');
    assert.equal(form.title_en, '');
  });
});

describe('draft validation and bilingual approval', () => {
  it('allows incomplete drafts while reporting missing bilingual approval fields', () => {
    const form = emptySafetyProfileForm();
    form.title_he = 'כותרת';
    form.before_en = 'Before';
    const missing = missingBilingualApprovalFields(form);
    assert.ok(missing.includes('title_en'));
    assert.ok(missing.includes('before_he'));
    assert.ok(missing.includes('stop_en'));
    const body = toSafetyDraftBody(form, { includeCode: true });
    assert.equal(body.title_he, 'כותרת');
    assert.equal(body.before_en, 'Before');
  });

  it('tracks dirty draft state and builds form from version content', () => {
    const baseline = emptySafetyProfileForm();
    const next = formFromVersion({
      id: 1,
      profile_id: 2,
      version: 1,
      status: 'draft',
      display_policy: 'every_start',
      requires_acknowledgement: true,
      approved_at: null,
      approved_by_id: null,
      created_at: null,
      updated_at: '2026-04-01T12:00:00+00:00',
      title_en: 'Calm start',
      title_he: 'התחלה רגועה',
      before_en: 'a',
      before_he: 'א',
      stop_en: 'b',
      stop_he: 'ב',
      after_stop_en: 'c',
      after_stop_he: 'ג',
      urgent_help_en: 'd',
      urgent_help_he: 'ד',
    });
    assert.equal(safetyFormsEqual(baseline, next), false);
    assert.equal(next.display_policy, 'every_start');
    assert.equal(next.requires_acknowledgement, true);
    assert.equal(missingBilingualApprovalFields(next).length, 0);
  });
});

describe('profile cloning titles', () => {
  it('prefers localized approved titles and falls back safely', () => {
    const title = profileTitle(
      {
        code: 'before_you_practice',
        current_approved_version: {
          id: 1,
          profile_id: 3,
          version: 2,
          status: 'approved',
          display_policy: 'once_per_version',
          requires_acknowledgement: false,
          approved_at: null,
          approved_by_id: null,
          created_at: null,
          updated_at: null,
          title_en: 'Before you practice',
          title_he: 'לפני התרגול',
        },
        open_draft_version: null,
      },
      'he',
    );
    assert.equal(title, 'לפני התרגול');
  });
});

describe('approval versus session confirmation and conflicts', () => {
  it('keeps assign/confirm permission gates separate from draft editing', () => {
    const confirmOnly = parseContentReviewPermissions({
      can_review: true,
      can_confirm_safety: true,
      can_edit_safety_drafts: false,
      can_approve_safety_profiles: false,
      permitted_actions: {
        assign_safety_profiles: true,
        confirm_safety_review: true,
        edit_safety_drafts: false,
        approve_safety_profiles: false,
      },
    });
    assert.equal(canAssignSafetyProfiles(confirmOnly), true);
    assert.equal(canConfirmSafetyReview(confirmOnly), true);
    assert.equal(canEditSafetyDrafts(confirmOnly), false);

    const editorOnly = parseContentReviewPermissions({
      can_edit_safety_drafts: true,
      permitted_actions: { edit_safety_drafts: true },
    });
    assert.equal(canEditSafetyDrafts(editorOnly), true);
    assert.equal(canAssignSafetyProfiles(editorOnly), false);
  });

  it('preserves unsaved local selection when approve-and-attach adds a profile', () => {
    const merged = mergeAttachedProfileIds([3, 9], [3], [3, 5]);
    assert.deepEqual(merged.selectedIds, [3, 9, 5]);
    assert.deepEqual(merged.baselineIds, [3, 5]);
  });

  it('surfaces concurrency conflicts without inventing a silent retry token', () => {
    const failure = parseContentReviewApiFailure(
      new StudioApiError('Catalog changed', 409, {
        error: 'Catalog changed',
        code: 'conflict',
        details: { expected_catalog_revision: 12, actual_catalog_revision: 13 },
      }),
    );
    assert.equal(failure.status, 409);
    assert.equal(failure.code, 'conflict');
    assert.equal(failure.details?.expected_catalog_revision, 12);
  });

  it('wires Hebrew safety copy and shared library/session components', () => {
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { contentReview: { safety: Record<string, string>; safetyLedeInteractive: string } };
    assert.equal(he.contentReview.safety.fieldTitle, 'שם הפרופיל');
    assert.equal(he.contentReview.safety.fieldBefore, 'לפני התרגול');
    assert.equal(he.contentReview.safety.fieldStop, 'מתי לעצור');
    assert.equal(he.contentReview.safety.fieldAfterStop, 'מה לעשות לאחר העצירה');
    assert.equal(he.contentReview.safety.fieldUrgentHelp, 'מתי לפנות לעזרה דחופה');
    assert.equal(he.contentReview.safety.selectProfile, 'בחירת פרופיל');
    assert.equal(he.contentReview.safety.cloneAndAdapt, 'שכפול והתאמה');
    assert.equal(he.contentReview.safety.approveAndAttach, 'אישור ושיוך לתרגול');
    assert.match(he.contentReview.safetyLedeInteractive, /הנחיות הבטיחות/);

    const stepSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSafetyStep.tsx'),
      'utf8',
    );
    assert.match(stepSource, /mergeApproveAndAttach/);
    assert.match(stepSource, /preserveLocalSelection/);
    assert.doesNotMatch(stepSource, /onAttached=\{\(\) => \{\s*void reloadSafety/);
  });

  it('uses calmer library copy and a dedicated row layout', () => {
    assert.equal(safetyUsageMessageKey(0), 'usageNone');
    assert.equal(safetyUsageMessageKey(2), 'usageCount');

    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { contentReview: { safety: Record<string, string> } };
    assert.equal(he.contentReview.safety.lifecycleFilter, 'סטטוס הפרופיל');
    assert.equal(he.contentReview.safety.usageNone, 'עדיין לא בשימוש');
    assert.equal(he.contentReview.safety.continueDraft, 'המשך טיוטה');

    const librarySource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/SafetyProfilesLibrary.tsx'),
      'utf8',
    );
    assert.match(librarySource, /studio-sp-row/);
    assert.match(librarySource, /StudioOverflowMenu/);
    assert.doesNotMatch(librarySource, /studio-cr-queue__row/);

    const css = readFileSync(join(process.cwd(), 'src/app/studio/studio.css'), 'utf8');
    assert.match(css, /\.studio-sp-row \{/);
    assert.match(css, /grid-template-columns: minmax\(0, 1fr\) auto;/);
    assert.match(css, /\.studio-cr-filters--queue/);
    assert.doesNotMatch(
      css,
      /\.studio-workspace__cards \{\s*[^}]*max-width: 42rem/,
    );
  });

  it('maps backend version statuses to localized labels and keeps guidance text intact', () => {
    assert.equal(safetyVersionStatusLabelKey('draft'), 'safety.statusDraft');
    assert.equal(safetyVersionStatusLabelKey('approved'), 'safety.statusApproved');
    assert.equal(safetyVersionStatusLabelKey('retired'), 'safety.statusRetired');
    assert.equal(safetyVersionStatusLabelKey('approved'), 'safety.statusApproved');
    assert.equal(isSafetyVersionStatus('approved'), true);
    assert.equal(safetyVersionStatusLabelKey('mystery'), 'safety.statusUnknown');

    const body = 'עצרו אם יש סחרחורת.\nהפסיקו את התרגול.';
    assert.equal(
      safetyGuidanceText({ stop_he: body, stop_en: 'Stop if dizzy.' }, 'stop', 'he'),
      body,
    );
    assert.equal(safetyGuidanceHeading('before', 'he'), 'לפני התרגול');
    assert.equal(safetyGuidanceHeading('stop', 'he'), 'מתי לעצור');
    assert.equal(safetyGuidanceHeading('after_stop', 'he'), 'מה לעשות לאחר העצירה');
    assert.equal(safetyGuidanceHeading('urgent_help', 'he'), 'מתי לפנות לעזרה דחופה');
    assert.equal(safetyGuidanceHeading('before', 'en'), 'Before practice');
    assert.equal(safetyGuidanceEmptyLabel('en'), 'None listed');

    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { contentReview: { safety: Record<string, string> } };
    const en = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8'),
    ) as { contentReview: { safety: Record<string, string> } };
    assert.equal(he.contentReview.safety.statusDraft, 'טיוטה');
    assert.equal(he.contentReview.safety.statusApproved, 'מאושרת');
    assert.equal(he.contentReview.safety.statusRetired, 'הוצאה משימוש');
    assert.equal(en.contentReview.safety.practitionerPreview, 'Practitioner preview');
    assert.equal(he.contentReview.safety.practitionerPreview, 'תצוגה מקדימה למתרגל');

    const detailSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/SafetyProfileDetailView.tsx'),
      'utf8',
    );
    assert.match(detailSource, /safetyVersionStatusLabelKey/);
    assert.match(detailSource, /SafetyGuidanceSections/);
    assert.match(detailSource, /SafetyProfilePractitionerPreview/);
    assert.doesNotMatch(detailSource, /status: version\.status/);

    const guidanceSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/SafetyGuidanceSections.tsx'),
      'utf8',
    );
    assert.match(guidanceSource, /safetyGuidanceHeading/);
    assert.match(guidanceSource, /dir=\{lang === 'he' \? 'rtl' : 'ltr'\}/);

    const css = readFileSync(join(process.cwd(), 'src/app/studio/studio.css'), 'utf8');
    assert.match(css, /\.studio-root section\.studio-cr-step/);
    assert.match(css, /\.studio-confirm-dialog__btn--secondary \{[\s\S]*padding: 0\.5625rem 1rem;/);
    assert.match(css, /section\.studio-sp-reading/);
    assert.match(css, /section\.studio-sp-guidance__section/);
    assert.match(css, /\.studio-sp-guidance__body \{[\s\S]*text-align: start;/);
    assert.match(css, /\.studio-cr-impact h3/);
  });
});
