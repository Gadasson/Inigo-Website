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
} from '@/lib/studio/guidedSessionTaxonomyLabels';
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
      'Topics help people discover your practice in the Guided library.',
    );
    assert.equal(
      he.fields.libraryTopicsHelper,
      'הנושאים עוזרים למתרגלים למצוא את התרגול שלך בספריית המודרכים.',
    );
    assert.equal(localizePrimaryCategoryLabel('meditation', 'Meditation', 'he'), 'מדיטציה');
    assert.equal(localizePrimaryCategoryLabel('sound-healing', 'Sound & Music', 'he'), 'צלילים ומוזיקה');
    assert.equal(localizeLibraryTopicLabel('before-sleep', 'Before Sleep', 'he'), 'לפני השינה');
    assert.equal(localizeLibraryTopicLabel('movement-poses', 'Movement & Poses', 'en'), 'Movement & Poses');
  });
});
