import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_DAILY_DISCOVERY_ACCESS,
  hasDailyDiscoveryStudioAccess,
  parseStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  bilingualDayNeedsPractice,
  buildSaveDraftBody,
  dayStatusFlags,
  formatDiscoveryDayHeading,
  formStateFromVersion,
  formStatesEqual,
  languageContentStatus,
  mergeBilingualCalendarDays,
  mergeBilingualSpecials,
  messagePreviewFromDay,
  problemsForOptionField,
  secondsFromMinutes,
  specialLanguageContentStatus,
} from '@/lib/studio/dailyDiscoveryEditor';
import { studioHomeView } from '@/lib/studio/studioAreas';

describe('daily discovery bootstrap access', () => {
  it('reads can_edit and can_publish from studio_access.daily_discovery', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: false, challenges: false, recipes: false },
        daily_discovery: { can_edit: true, can_publish: false },
      },
    });
    assert.equal(parsed.enabled, true);
    assert.equal(parsed.dailyDiscovery.can_edit, true);
    assert.equal(parsed.dailyDiscovery.can_publish, false);
    assert.equal(hasDailyDiscoveryStudioAccess(parsed), true);
    assert.equal(studioHomeView(parsed).showDailyDiscovery, true);
    assert.equal(studioHomeView(parsed).showNeutralEmpty, false);
  });

  it('lets publish-only accounts enter the area', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: {},
        daily_discovery: { can_edit: false, can_publish: true },
      },
    });
    assert.equal(hasDailyDiscoveryStudioAccess(parsed), true);
    assert.equal(parsed.dailyDiscovery.can_edit, false);
    assert.equal(parsed.dailyDiscovery.can_publish, true);
  });

  it('denies the area when both DD perms are false', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { guided_sessions: true },
        daily_discovery: { can_edit: false, can_publish: false },
      },
    });
    assert.equal(hasDailyDiscoveryStudioAccess(parsed), false);
    assert.deepEqual(parsed.dailyDiscovery, EMPTY_DAILY_DISCOVERY_ACCESS);
    assert.equal(studioHomeView(parsed).showDailyDiscovery, false);
  });

  it('treats missing daily_discovery as closed', () => {
    const parsed = parseStudioAccess({
      studio_access: {
        enabled: true,
        capabilities: { recipes: true },
      },
    });
    assert.equal(parsed.dailyDiscovery.can_edit, false);
    assert.equal(parsed.dailyDiscovery.can_publish, false);
    assert.equal(hasDailyDiscoveryStudioAccess(parsed), false);
  });
});

describe('daily discovery draft helpers', () => {
  it('builds a partial save payload with empty targets', () => {
    const form = formStateFromVersion({
      version_id: 1,
      version_number: 1,
      status: 'draft',
      is_live: false,
      language: 'he',
      discovery_id: 'dsc_1',
      discovery_pk: 1,
      discovery_label: 'label',
      title: '',
      message: 'hello',
      question: '?',
      draft_revision: 2,
      options: [
        {
          option_id: 'dpt_1',
          position: 1,
          label: 'A',
          description: '',
          target_hint: '',
          target: { kind: '' },
          fallback: null,
          target_problems: ['target_missing'],
          fallback_problems: [],
        },
        {
          option_id: 'dpt_2',
          position: 2,
          label: 'B',
          description: '',
          target_hint: '',
          target: {
            kind: 'timer',
            practice_type: 'meditation',
            duration_seconds: 180,
          },
          fallback: null,
          target_problems: [],
          fallback_problems: [],
        },
      ],
    });
    const body = buildSaveDraftBody(form, 2);
    assert.equal(body.message, 'hello');
    assert.equal(body.expected_revision, 2);
    assert.equal(body.options?.[0]?.target?.kind, '');
    assert.equal(body.options?.[1]?.target?.kind, 'timer');
    assert.equal(body.options?.[1]?.target?.duration_seconds, 180);
  });

  it('maps validation problems to option position and field', () => {
    const problems = problemsForOptionField(
      [
        { scope: 'option', position: 2, field: 'target', code: 'target_missing' },
        { scope: 'option', position: 1, field: 'label', code: 'label_missing' },
      ],
      2,
      'target',
    );
    assert.equal(problems.length, 1);
    assert.equal(problems[0]?.code, 'target_missing');
  });

  it('flags calendar day states from server fields', () => {
    assert.deepEqual(
      dayStatusFlags({
        has_calendar_entry: true,
        draft_version: { id: 1 },
        published_version: { id: 2 },
        missing_targets: true,
      }),
      { hasDraft: true, hasPublished: true, missingTargets: true, empty: false },
    );
    assert.equal(secondsFromMinutes(3), 180);
  });

  it('formats readable day headings for he and en', () => {
    assert.match(formatDiscoveryDayHeading(12, 2, 'he'), /2/);
    assert.match(formatDiscoveryDayHeading(12, 2, 'he'), /דצמבר/);
    assert.equal(formatDiscoveryDayHeading(12, 2, 'en'), 'December 2');
  });

  it('previews message text from draft before published', () => {
    assert.equal(
      messagePreviewFromDay({
        draft_version: { message: '  Draft   line  ' },
        published_version: { message: 'Published' },
      }),
      'Draft line',
    );
    assert.equal(
      messagePreviewFromDay({
        draft_version: null,
        published_version: { message: 'Published only' },
      }),
      'Published only',
    );
    assert.equal(messagePreviewFromDay({}), '');
  });

  it('classifies per-language content status', () => {
    assert.equal(languageContentStatus(null), 'unassigned');
    assert.equal(
      languageContentStatus({
        has_calendar_entry: true,
        draft_version: null,
        published_version: null,
      }),
      'noVersion',
    );
    assert.equal(
      languageContentStatus({
        has_calendar_entry: true,
        draft_version: { id: 1 },
        published_version: { id: 2 },
      }),
      'publishedAndDraft',
    );
  });

  it('merges he and en calendar days by date', () => {
    const merged = mergeBilingualCalendarDays(
      [
        {
          month: 12,
          day: 2,
          date_key: '12-02',
          has_calendar_entry: true,
          draft_version: { message: 'שלום' },
          published_version: null,
          missing_targets: true,
        },
      ],
      [
        {
          month: 12,
          day: 2,
          date_key: '12-02',
          has_calendar_entry: true,
          draft_version: null,
          published_version: { message: 'Hello' },
          missing_targets: false,
        },
        {
          month: 12,
          day: 3,
          date_key: '12-03',
          has_calendar_entry: false,
          draft_version: null,
          published_version: null,
          missing_targets: false,
        },
      ],
    );
    assert.equal(merged.length, 2);
    assert.equal(languageContentStatus(merged[0]?.he), 'draft');
    assert.equal(languageContentStatus(merged[0]?.en), 'published');
    assert.equal(bilingualDayNeedsPractice(merged[0]!), true);
    assert.equal(bilingualDayNeedsPractice(merged[1]!), false);
  });

  it('detects form dirty state by deep equality', () => {
    const base = formStateFromVersion(null);
    assert.equal(formStatesEqual(base, formStateFromVersion(null)), true);
    assert.equal(
      formStatesEqual(base, { ...base, message: 'changed' }),
      false,
    );
  });

  it('merges special placements by id across languages', () => {
    const merged = mergeBilingualSpecials(
      [
        {
          id: 7,
          placement_date: '2026-12-24',
          status: 'active',
          label: 'ערב חג',
          draft_version: null,
          published_version: { id: 1 },
        },
      ],
      [
        {
          id: 7,
          placement_date: '2026-12-24',
          status: 'active',
          label: 'ערב חג',
          draft_version: { id: 2 },
          published_version: null,
        },
      ],
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0]?.id, 7);
    assert.equal(specialLanguageContentStatus(merged[0]?.he), 'published');
    assert.equal(specialLanguageContentStatus(merged[0]?.en), 'draft');
  });
});
