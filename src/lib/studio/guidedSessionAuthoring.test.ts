import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import {
  applyAuthoringTaxonomyToForm,
  buildGuidedSessionPatch,
  createDefaultGuidedSessionForm,
  guidedSessionTaxonomyIsComplete,
  sessionToEditorForm,
  type GuidedSessionEditorForm,
} from '@/lib/studio/guidedSessionEditorForm';
import { buildLiveGuidedSessionPatch } from '@/lib/studio/liveGuidedSessionPatch';
import {
  applyPrimaryCategorySelectionToForm,
  buildLibraryTopicCreateFields,
  getLibraryTopicsForPractice,
  libraryTopicsFromSession,
  normalizeGuidedSessionTaxonomy,
  toggleLibraryTopic,
} from '@/lib/studio/guidedSessionTaxonomy';
import {
  localizeLibraryTopicLabel,
  localizePrimaryCategoryLabel,
  taxonomyTranslation,
} from '@/lib/studio/guidedSessionTaxonomyLabels';
import { buildSessionOptionsPath } from '@/lib/studio/challengeEditor';
import { LIVE_SAFE_EDIT_FIELDS } from '@/lib/studio/guidedSessionCapabilities';
import { buildGuidedSessionWorkspaceReadiness } from '@/lib/studio/workspaceReadiness';
import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';

const V2_TAXONOMY = normalizeGuidedSessionTaxonomy({
  primary_categories: [
    {
      code: 'meditation',
      label: 'Meditation',
      sub_categories: [
        { code: 'sleep', label: 'Sleep' },
        { code: 'love', label: 'Love' },
        { code: 'stress-relief', label: 'Stress Relief' },
        { code: 'gratitude', label: 'Gratitude' },
      ],
      library_topics: [
        { code: 'morning', label: 'Morning' },
        { code: 'relaxation', label: 'Relaxation' },
        { code: 'before-sleep', label: 'Before Sleep' },
        { code: 'gratitude', label: 'Gratitude' },
        { code: 'love-acceptance', label: 'Love & Acceptance' },
      ],
    },
    {
      code: 'yoga',
      label: 'Yoga',
      sub_categories: [{ code: 'morning-flow', label: 'Morning Flow' }],
      library_topics: [
        { code: 'movement-poses', label: 'Movement & Poses' },
        { code: 'mantras', label: 'Mantras' },
      ],
    },
    {
      code: 'breathing',
      label: 'Breathing',
      sub_categories: [{ code: 'breath-awareness', label: 'Breath Awareness' }],
      library_topics: [],
    },
  ],
});

const EXPANDED_PUBLIC_TOPICS: Record<
  string,
  Array<{ code: string; label: string; translation_key: string }>
> = {
  meditation: [
    { code: 'morning', label: 'Morning', translation_key: 'railMorning' },
    { code: 'relaxation', label: 'Relaxation', translation_key: 'railRelaxation' },
    { code: 'before-sleep', label: 'Before Sleep', translation_key: 'railBeforeSleep' },
    { code: 'gratitude', label: 'Gratitude', translation_key: 'railGratitude' },
    { code: 'love-acceptance', label: 'Love & Acceptance', translation_key: 'railLoveAcceptance' },
  ],
  yoga: [
    { code: 'movement-poses', label: 'Movement & Poses', translation_key: 'railMovementPoses' },
    { code: 'mantras', label: 'Mantras', translation_key: 'railMantras' },
  ],
  'mindful-movement': [
    { code: 'mindful-mobility', label: 'Mobility', translation_key: 'railMindfulMobility' },
    { code: 'body-release', label: 'Body Release', translation_key: 'railBodyRelease' },
    { code: 'energy-flow', label: 'Flow & Energy', translation_key: 'railFlowAndEnergy' },
    { code: 'free-movement', label: 'Free Movement', translation_key: 'railFreeMovement' },
  ],
  strength: [
    { code: 'core-strength', label: 'Core & Back', translation_key: 'railCoreAndBack' },
    { code: 'upper-body', label: 'Upper Body', translation_key: 'railUpperBody' },
    { code: 'lower-body', label: 'Lower Body', translation_key: 'railLowerBody' },
    { code: 'full-body', label: 'Full Body', translation_key: 'railFullBody' },
  ],
  breathing: [
    { code: 'breath-relaxation', label: 'Relaxation', translation_key: 'railBreathRelaxation' },
    { code: 'breath-energy', label: 'Energy', translation_key: 'railBreathEnergy' },
    { code: 'breath-focus', label: 'Focus', translation_key: 'railBreathFocus' },
    { code: 'breath-holds', label: 'Breath Holds', translation_key: 'railBreathHolds' },
  ],
  pilates: [
    { code: 'pilates-core', label: 'Core Strength', translation_key: 'railPilatesCore' },
    { code: 'posture-back', label: 'Posture', translation_key: 'railPosture' },
    { code: 'pilates-full-body', label: 'Full Body', translation_key: 'railPilatesFullBody' },
  ],
  'somatic-body-awareness': [
    { code: 'body-scan', label: 'Body Scan', translation_key: 'railBodyScan' },
    { code: 'tension-release', label: 'Tension Release', translation_key: 'railTensionRelease' },
  ],
  'recovery-rest': [
    { code: 'recovery-relaxation', label: 'Relaxation', translation_key: 'railRecoveryRelaxation' },
    { code: 'stretching', label: 'Stretching', translation_key: 'railStretching' },
    { code: 'deep-rest', label: 'Deep Rest', translation_key: 'railDeepRest' },
  ],
  'sound-healing': [
    { code: 'nature-soundscape', label: 'Nature Sounds', translation_key: 'railNatureSounds' },
    { code: 'music', label: 'Music', translation_key: 'railMusic' },
    {
      code: 'singing-bowls',
      label: 'Singing Bowls & Sounds',
      translation_key: 'railSingingBowlsAndSounds',
    },
  ],
};

const PRIMARY_CATEGORY_KEYS: Record<string, string> = {
  meditation: 'categoryMeditation',
  yoga: 'categoryYoga',
  'mindful-movement': 'categoryMindfulMovement',
  strength: 'categoryStrength',
  breathing: 'categoryBreathing',
  pilates: 'categoryPilates',
  'somatic-body-awareness': 'categorySomaticBodyAwareness',
  'recovery-rest': 'categoryRecoveryRest',
  'sound-healing': 'categorySoundHealing',
};

const EXPANDED_TAXONOMY = normalizeGuidedSessionTaxonomy({
  primary_categories: Object.entries(EXPANDED_PUBLIC_TOPICS).map(([code, library_topics]) => ({
    code,
    label: code,
    translation_key: PRIMARY_CATEGORY_KEYS[code],
    library_topics,
    sub_categories: [{ code: 'sleep', label: 'Sleep', translation_key: 'railSleep' }],
  })),
});

const LEGACY_TAXONOMY = normalizeGuidedSessionTaxonomy({
  primary_categories: [
    {
      code: 'meditation',
      label: 'Meditation',
      sub_categories: [
        { code: 'sleep', label: 'Sleep' },
        { code: 'stress-relief', label: 'Stress Relief' },
      ],
    },
  ],
});

function session(overrides: Partial<StudioGuidedSession> = {}): StudioGuidedSession {
  return {
    id: 9,
    session_id: 'morning-sit',
    title: 'Morning sit',
    status: 'draft',
    description: 'A soft morning practice for the body.',
    duration: '00:10:00',
    primary_category: 'meditation',
    sub_categories: ['sleep', 'gratitude'],
    library_topic_codes: ['gratitude'],
    internal_classification_codes: ['sleep'],
    instructor: 'Ada',
    environment: 'indoor',
    background_music: 'ambient',
    ...overrides,
  };
}

function v2Form(overrides: Partial<GuidedSessionEditorForm> = {}): GuidedSessionEditorForm {
  return {
    ...createDefaultGuidedSessionForm('Ada'),
    title: 'Morning sit',
    description: 'A soft morning practice for the body.',
    practice: 'meditation',
    usesLibraryTopics: true,
    libraryTopicsKnown: true,
    libraryTopics: ['gratitude'],
    internalClassificationCodes: ['sleep'],
    instructor: 'Ada',
    ...overrides,
  };
}

describe('authoring taxonomy contract', () => {
  it('reads public library topics and ignores internal subcategory dumps', () => {
    assert.equal(V2_TAXONOMY.libraryTopicsSupported, true);
    assert.deepEqual(
      getLibraryTopicsForPractice(V2_TAXONOMY, 'meditation').map((topic) => topic.code),
      ['morning', 'relaxation', 'before-sleep', 'gratitude', 'love-acceptance'],
    );
    assert.deepEqual(getLibraryTopicsForPractice(V2_TAXONOMY, 'yoga').map((topic) => topic.code), [
      'movement-poses',
      'mantras',
    ]);
    assert.deepEqual(getLibraryTopicsForPractice(V2_TAXONOMY, 'breathing'), []);
  });

  it('reads every expanded category topic from the taxonomy payload', () => {
    assert.equal(EXPANDED_TAXONOMY.practices.length, 9);
    assert.equal(
      EXPANDED_TAXONOMY.practices.reduce(
        (count, practice) => count + practice.libraryTopics.length,
        0,
      ),
      30,
    );
    assert.deepEqual(
      getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'mindful-movement').map((topic) => topic.code),
      ['mindful-mobility', 'body-release', 'energy-flow', 'free-movement'],
    );
    assert.deepEqual(
      getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'strength').map((topic) => topic.label),
      ['Core & Back', 'Upper Body', 'Lower Body', 'Full Body'],
    );
    assert.deepEqual(
      getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'breathing').map((topic) => topic.code),
      ['breath-relaxation', 'breath-energy', 'breath-focus', 'breath-holds'],
    );
  });

  it('keeps configured topics available even when a category currently has no sessions', () => {
    const unused = getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'sound-healing');
    assert.equal(unused.length, 3);
    assert.equal(unused[0]?.translationKey, 'railNatureSounds');
  });

  it('hides topics when the category list is empty and does not auto-select the first topic', () => {
    assert.deepEqual(getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'somatic-body-awareness').length, 2);
    const emptyCategory = normalizeGuidedSessionTaxonomy({
      primary_categories: [
        {
          code: 'breathing',
          label: 'Breathing',
          library_topics: [],
        },
      ],
    });
    assert.deepEqual(getLibraryTopicsForPractice(emptyCategory, 'breathing'), []);
    const created = applyAuthoringTaxonomyToForm(
      createDefaultGuidedSessionForm('Ada'),
      null,
      EXPANDED_TAXONOMY,
    );
    assert.deepEqual(created.libraryTopics, []);
  });

  it('keeps the legacy contract when library_topics is absent', () => {
    assert.equal(LEGACY_TAXONOMY.libraryTopicsSupported, false);
    assert.deepEqual(getLibraryTopicsForPractice(LEGACY_TAXONOMY, 'meditation'), []);
  });

  it('does not treat a missing library_topic_codes field as an empty list', () => {
    const legacySession = session({
      library_topic_codes: undefined,
      internal_classification_codes: undefined,
    });
    const missing = libraryTopicsFromSession(legacySession, null);
    assert.equal(missing.known, false);
    assert.deepEqual(missing.topics, []);

    const derived = libraryTopicsFromSession(legacySession, V2_TAXONOMY);
    assert.equal(derived.known, false);
    assert.deepEqual(derived.topics, ['gratitude']);
  });
});

describe('library topic authoring payloads', () => {
  it('creates a meditation draft with selected public topics only', () => {
    const fields = buildLibraryTopicCreateFields('meditation', ['morning', 'gratitude']);
    assert.deepEqual(fields, {
      primary_category: 'meditation',
      category: 'stress-relief',
      library_topic_codes: ['morning', 'gratitude'],
    });
  });

  it('creates a category without public topics and does not require a focus', () => {
    const form = v2Form({ practice: 'breathing', libraryTopics: [], focus: '' });
    assert.equal(guidedSessionTaxonomyIsComplete(form), true);
    const readiness = buildGuidedSessionWorkspaceReadiness(session({ primary_category: 'breathing' }), form);
    assert.equal(
      readiness.items.find((item) => item.id === 'details')?.state,
      'complete',
    );
    assert.equal(readiness.publishable, false);
    assert.equal(
      readiness.items.find((item) => item.id === 'primary-media')?.state,
      'waiting',
    );
    assert.equal(readiness.items.find((item) => item.id === 'cover')?.state, 'waiting');
  });

  it('creates mindful movement, strength, and breathing drafts with the selected public topics', () => {
    assert.deepEqual(
      buildLibraryTopicCreateFields('mindful-movement', ['mindful-mobility', 'energy-flow'])
        .library_topic_codes,
      ['mindful-mobility', 'energy-flow'],
    );
    assert.deepEqual(
      buildLibraryTopicCreateFields('strength', ['core-strength']).library_topic_codes,
      ['core-strength'],
    );
    assert.deepEqual(
      buildLibraryTopicCreateFields('breathing', ['breath-holds']).library_topic_codes,
      ['breath-holds'],
    );
    assert.equal(
      Object.hasOwn(
        buildLibraryTopicCreateFields('meditation', ['morning', 'gratitude']),
        'sub_category_codes',
      ),
      false,
    );
  });

  it('omits unchanged topic fields from draft patches', () => {
    const baseline = v2Form({ title: 'Morning sit' });
    const patch = buildGuidedSessionPatch(v2Form({ title: 'Evening sit' }), baseline);
    assert.deepEqual(patch, { title: 'Evening sit' });
    assert.equal(Object.hasOwn(patch, 'library_topic_codes'), false);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });

  it('sends an explicit empty topic list only when the creator clears topics', () => {
    const patch = buildGuidedSessionPatch(v2Form({ libraryTopics: [] }), v2Form());
    assert.deepEqual(patch.library_topic_codes, []);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });

  it('does not replace hidden classifications with only visible topics on unrelated edits', () => {
    const form = applyAuthoringTaxonomyToForm(
      sessionToEditorForm(session()),
      session(),
      V2_TAXONOMY,
    );
    const patch = buildGuidedSessionPatch(
      { ...form, description: 'Updated description for the session.' },
      form,
    );
    assert.equal(patch.description, 'Updated description for the session.');
    assert.equal(Object.hasOwn(patch, 'library_topic_codes'), false);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
    assert.deepEqual(form.internalClassificationCodes, ['sleep']);
  });

  it('loads public topics from a historical session and keeps hidden internals off the write path', () => {
    const historical = session({
      library_topic_codes: ['before-sleep'],
      internal_classification_codes: ['inner-journey', 'sleep'],
      sub_categories: ['before-sleep', 'inner-journey', 'sleep'],
    });
    const form = applyAuthoringTaxonomyToForm(
      sessionToEditorForm(historical),
      historical,
      EXPANDED_TAXONOMY,
    );
    assert.deepEqual(form.libraryTopics, ['before-sleep']);
    assert.deepEqual(form.internalClassificationCodes, ['inner-journey', 'sleep']);
    const patch = buildGuidedSessionPatch(
      { ...form, title: 'Evening sit' },
      form,
    );
    assert.deepEqual(patch, { title: 'Evening sit' });
    assert.equal(Object.hasOwn(patch, 'library_topic_codes'), false);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });

  it('preserves the legacy patch path when the authoring contract is absent', () => {
    const baseline = {
      ...createDefaultGuidedSessionForm('Ada'),
      practice: 'meditation',
      focus: 'sleep',
    };
    const patch = buildGuidedSessionPatch({ ...baseline, focus: 'stress-relief' }, baseline);
    assert.deepEqual(patch.sub_category_codes, ['stress-relief']);
    assert.equal(Object.hasOwn(patch, 'library_topic_codes'), false);
  });
});

describe('primary category changes', () => {
  it('clears incompatible visible topics and restores them when switching back', () => {
    const start = v2Form({ libraryTopics: ['morning', 'gratitude'] });
    const toYoga = applyPrimaryCategorySelectionToForm(start, 'yoga', V2_TAXONOMY, undefined);
    assert.equal(toYoga.practice, 'yoga');
    assert.deepEqual(toYoga.libraryTopics, []);

    const yogaWithTopic = {
      ...toYoga,
      libraryTopics: toggleLibraryTopic(
        toYoga.libraryTopics,
        'movement-poses',
        getLibraryTopicsForPractice(V2_TAXONOMY, 'yoga'),
      ),
    };
    assert.deepEqual(yogaWithTopic.libraryTopics, ['movement-poses']);

    const back = applyPrimaryCategorySelectionToForm(
      yogaWithTopic,
      'meditation',
      V2_TAXONOMY,
      start.libraryTopics,
    );
    assert.deepEqual(back.libraryTopics, ['morning', 'gratitude']);
  });

  it('switches a draft from meditation to mindful movement without keeping incompatible topics', () => {
    const start = v2Form({ libraryTopics: ['morning', 'gratitude'] });
    const next = applyPrimaryCategorySelectionToForm(
      start,
      'mindful-movement',
      EXPANDED_TAXONOMY,
      undefined,
    );
    assert.equal(next.practice, 'mindful-movement');
    assert.deepEqual(next.libraryTopics, []);
    const selected = {
      ...next,
      libraryTopics: toggleLibraryTopic(
        next.libraryTopics,
        'mindful-mobility',
        getLibraryTopicsForPractice(EXPANDED_TAXONOMY, 'mindful-movement'),
      ),
    };
    const patch = buildGuidedSessionPatch(
      v2Form({
        practice: 'mindful-movement',
        libraryTopics: selected.libraryTopics,
      }),
      start,
    );
    assert.equal(patch.primary_category, 'mindful-movement');
    assert.deepEqual(patch.library_topic_codes, ['mindful-mobility']);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });

  it('sends topic codes after a known category change without sub_category_codes', () => {
    const baseline = v2Form({ practice: 'meditation', libraryTopics: ['morning'] });
    const next = v2Form({ practice: 'yoga', libraryTopics: ['movement-poses'] });
    const patch = buildGuidedSessionPatch(next, baseline);
    assert.equal(patch.primary_category, 'yoga');
    assert.deepEqual(patch.library_topic_codes, ['movement-poses']);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });
});

describe('live topic edits', () => {
  it('allowlists library_topic_codes and patches only changed public topics', () => {
    assert.equal((LIVE_SAFE_EDIT_FIELDS as readonly string[]).includes('library_topic_codes'), true);
    const baseline = v2Form();
    const patch = buildLiveGuidedSessionPatch(
      v2Form({ libraryTopics: ['morning', 'gratitude'] }),
      baseline,
    );
    assert.deepEqual(patch, { library_topic_codes: ['morning', 'gratitude'] });
    assert.equal(Object.hasOwn(patch, 'primary_category'), false);
    assert.equal(Object.hasOwn(patch, 'sub_category_codes'), false);
  });
});

describe('localization', () => {
  it('uses the approved Hebrew and English labels', () => {
    assert.equal(en.fields.primaryCategory, 'Primary category');
    assert.equal(he.fields.primaryCategory, 'קטגוריה ראשית');
    assert.equal(en.fields.libraryTopics, 'Library topics');
    assert.equal(he.fields.libraryTopics, 'נושאים שיופיעו בספרייה');
    assert.equal(
      en.fields.libraryTopicsHelper,
      'Choose one or more topics to help people find this practice in the library.',
    );
    assert.equal(
      he.fields.libraryTopicsHelper,
      'אפשר לבחור נושא אחד או יותר כדי לעזור למתרגלים למצוא את התרגול בספרייה.',
    );
    assert.equal(localizePrimaryCategoryLabel('meditation', 'Meditation', 'he'), 'מדיטציה');
    assert.equal(localizePrimaryCategoryLabel('sound-healing', 'Sound & Music', 'he'), 'צלילים ומוזיקה');
    assert.equal(localizeLibraryTopicLabel('before-sleep', 'Before Sleep', 'he'), 'לפני השינה');
    assert.equal(localizeLibraryTopicLabel('movement-poses', 'Movement & Poses', 'en'), 'Movement & Poses');
  });

  it('resolves expanded public topics from backend translation keys', () => {
    const expectedHebrew: Record<string, string> = {
      morning: 'לבוקר',
      relaxation: 'להירגע',
      'before-sleep': 'לפני השינה',
      gratitude: 'הכרת תודה',
      'love-acceptance': 'אהבה וקבלה',
      'movement-poses': 'תנועה ותנוחות',
      mantras: 'מנטרות',
      'mindful-mobility': 'תנועתיות',
      'body-release': 'שחרור הגוף',
      'energy-flow': 'זרימה ואנרגיה',
      'free-movement': 'תנועה חופשית',
      'core-strength': 'בטן וגב',
      'upper-body': 'פלג גוף עליון',
      'lower-body': 'פלג גוף תחתון',
      'full-body': 'כל הגוף',
      'breath-relaxation': 'להירגע',
      'breath-energy': 'להתעורר',
      'breath-focus': 'להתרכז',
      'breath-holds': 'עצירות נשימה',
      'pilates-core': 'חיזוק הליבה',
      'posture-back': 'יציבה',
      'pilates-full-body': 'כל הגוף',
      'body-scan': 'סריקת גוף',
      'tension-release': 'שחרור מתח',
      'recovery-relaxation': 'הרפיה',
      stretching: 'מתיחות',
      'deep-rest': 'מנוחה עמוקה',
      'nature-soundscape': 'צלילי טבע',
      music: 'מוזיקה',
      'singing-bowls': 'קערות וצלילים',
    };
    const publicTopics = EXPANDED_TAXONOMY.practices.flatMap((practice) =>
      practice.libraryTopics.map((topic) => ({ practice: practice.code, ...topic })),
    );
    assert.equal(EXPANDED_TAXONOMY.practices.length, 9);
    assert.equal(publicTopics.length, 30);
    assert.deepEqual(
      publicTopics.map((topic) => topic.code).sort(),
      Object.keys(expectedHebrew).sort(),
    );

    for (const topic of publicTopics) {
      assert.equal(
        localizeLibraryTopicLabel(topic.code, topic.label, 'en', topic.translationKey),
        topic.label,
      );
      assert.equal(
        localizeLibraryTopicLabel(topic.code, topic.label, 'he', topic.translationKey),
        expectedHebrew[topic.code],
      );
    }
  });

  it('keeps legacy translation meanings for reused internal keys', () => {
    assert.equal(taxonomyTranslation('railSleep', 'he'), 'שינה');
    assert.equal(taxonomyTranslation('railLove', 'he'), 'אהבה');
    assert.equal(taxonomyTranslation('railEnergyFlow', 'en'), 'Energy Flow');
    assert.equal(taxonomyTranslation('railCoreStrength', 'he'), 'כוח ליבה');
    assert.equal(taxonomyTranslation('railFullBody', 'he'), 'כל הגוף');
    assert.equal(taxonomyTranslation('railPilatesFullBody', 'he'), 'כל הגוף');
    assert.equal(en.taxonomy.railBeforeSleep, 'Before Sleep');
    assert.equal(he.taxonomy.railLoveAcceptance, 'אהבה וקבלה');
  });
});

describe('session pickers', () => {
  it('keeps challenge and daily discovery pickers free of category filters', () => {
    assert.equal(
      buildSessionOptionsPath({ q: 'Sun', ownerKind: 'platform' }),
      '/api/studio/challenges/session-options/?q=Sun&owner_kind=platform',
    );
    assert.equal(buildSessionOptionsPath({}).includes('primary_category'), false);
    assert.equal(buildSessionOptionsPath({}).includes('library_topic'), false);
  });
});
