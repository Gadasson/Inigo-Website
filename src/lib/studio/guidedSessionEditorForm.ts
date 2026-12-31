import type {
  StudioGuidedSession,
  UpdateGuidedSessionDraftPayload,
} from '@/lib/api/studioGuidedSessions';
import {
  isValidEstimatedDurationMmSs,
  mmSsToDurationString,
  parseApiDurationToMmSsParts,
} from '@/lib/studio/formatDuration';
import {
  buildGuidedSessionTaxonomyPayload,
  libraryTopicsEqual,
  libraryTopicsFromSession,
  uniqueCodes,
  type GuidedSessionTaxonomy,
} from '@/lib/studio/guidedSessionTaxonomy';
import { GUIDED_SESSION_CREATE_DEFAULTS } from '@/lib/studio/guidedSessionOptions';
import {
  normalizeTimeSuitability,
  timeSuitabilityEqual,
  type TimeSuitabilityValue,
} from '@/lib/studio/timeSuitability';

export type GuidedSessionEditorForm = {
  title: string;
  description: string;
  durationMm: string;
  durationSs: string;
  language: string;
  soundGender: string;
  difficulty: string;
  practice: string;
  focus: string;
  libraryTopics: string[];
  /** True when the session payload included library_topic_codes. */
  libraryTopicsKnown: boolean;
  /** True when the current taxonomy uses the additive library-topic contract. */
  usesLibraryTopics: boolean;
  /** Hidden classifications kept for compatibility; never edited in the new UI. */
  internalClassificationCodes: string[];
  instructor: string;
  environment: string;
  backgroundMusic: string;
  backgroundMusicCreator: string;
  accessTier: string;
  tagsText: string;
  timeSuitability: TimeSuitabilityValue[];
  practiceStartAudioSeconds?: number | null;
  practiceStartVideoSeconds?: number | null;
};

export function parseTagsText(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function tagsToText(tags: string[] | undefined): string {
  return (tags ?? []).join(', ');
}

function sessionFocusCode(session: StudioGuidedSession): string {
  const fromSubCategories = session.sub_categories?.[0];
  if (typeof fromSubCategories === 'string' && fromSubCategories.trim()) {
    return fromSubCategories.trim();
  }
  return '';
}

function sessionInternalCodes(session: StudioGuidedSession): string[] {
  if (Array.isArray(session.internal_classification_codes)) {
    return uniqueCodes(session.internal_classification_codes);
  }
  return uniqueCodes(session.sub_categories ?? []);
}

export function createDefaultGuidedSessionForm(
  instructor = 'Creator',
): GuidedSessionEditorForm {
  return {
    title: '',
    description: '',
    durationMm: '10',
    durationSs: '00',
    language: 'en',
    soundGender: 'neutral',
    difficulty: 'beginner',
    practice: '',
    focus: '',
    libraryTopics: [],
    libraryTopicsKnown: false,
    usesLibraryTopics: false,
    internalClassificationCodes: [],
    instructor,
    environment: GUIDED_SESSION_CREATE_DEFAULTS.environment,
    backgroundMusic: GUIDED_SESSION_CREATE_DEFAULTS.background_music,
    backgroundMusicCreator: '',
    accessTier: GUIDED_SESSION_CREATE_DEFAULTS.access_tier,
    tagsText: '',
    timeSuitability: normalizeTimeSuitability(
      GUIDED_SESSION_CREATE_DEFAULTS.time_suitability,
    ),
    practiceStartAudioSeconds: null,
    practiceStartVideoSeconds: null,
  };
}

export function sessionToEditorForm(session: StudioGuidedSession): GuidedSessionEditorForm {
  const durationParts = parseApiDurationToMmSsParts(session.duration);
  const topics = libraryTopicsFromSession(session, null);

  return {
    title: session.title ?? '',
    description: session.description ?? '',
    durationMm: durationParts.mm,
    durationSs: durationParts.ss,
    language: session.language ?? 'en',
    soundGender: session.sound_gender ?? 'neutral',
    difficulty: session.difficulty ?? 'beginner',
    practice: session.primary_category ?? '',
    focus: sessionFocusCode(session),
    libraryTopics: topics.topics,
    libraryTopicsKnown: topics.known,
    usesLibraryTopics: topics.known,
    internalClassificationCodes: sessionInternalCodes(session),
    instructor: session.instructor ?? '',
    environment: session.environment ?? GUIDED_SESSION_CREATE_DEFAULTS.environment,
    backgroundMusic: session.background_music ?? GUIDED_SESSION_CREATE_DEFAULTS.background_music,
    backgroundMusicCreator: session.background_music_creator ?? '',
    accessTier: session.access_tier ?? GUIDED_SESSION_CREATE_DEFAULTS.access_tier,
    tagsText: tagsToText(session.tags),
    timeSuitability: normalizeTimeSuitability(session.time_suitability),
    practiceStartAudioSeconds: session.practice_start_audio_seconds ?? null,
    practiceStartVideoSeconds: session.practice_start_video_seconds ?? null,
  };
}

/** Align a loaded form with the current taxonomy without treating missing topics as empty. */
export function applyAuthoringTaxonomyToForm(
  form: GuidedSessionEditorForm,
  session: StudioGuidedSession | null,
  taxonomy: GuidedSessionTaxonomy | null,
): GuidedSessionEditorForm {
  const usesLibraryTopics = Boolean(taxonomy?.libraryTopicsSupported);
  if (!usesLibraryTopics) {
    return {
      ...form,
      usesLibraryTopics: false,
    };
  }

  if (form.libraryTopicsKnown || !session) {
    return {
      ...form,
      usesLibraryTopics: true,
      libraryTopicsKnown: form.libraryTopicsKnown || !session,
    };
  }

  const derived = libraryTopicsFromSession(session, taxonomy);
  return {
    ...form,
    usesLibraryTopics: true,
    libraryTopics: derived.topics,
    libraryTopicsKnown: derived.known,
    internalClassificationCodes: Array.isArray(session.internal_classification_codes)
      ? uniqueCodes(session.internal_classification_codes)
      : uniqueCodes(
          (session.sub_categories ?? []).filter(
            (code) => !derived.topics.includes(code),
          ),
        ),
  };
}

function durationChanged(
  form: GuidedSessionEditorForm,
  baseline: GuidedSessionEditorForm,
): boolean {
  return form.durationMm !== baseline.durationMm || form.durationSs !== baseline.durationSs;
}

function taxonomyChanged(
  form: GuidedSessionEditorForm,
  baseline: GuidedSessionEditorForm,
): boolean {
  if (form.usesLibraryTopics || baseline.usesLibraryTopics) {
    return (
      form.practice !== baseline.practice ||
      !libraryTopicsEqual(form.libraryTopics, baseline.libraryTopics)
    );
  }
  return form.practice !== baseline.practice || form.focus !== baseline.focus;
}

export function guidedSessionTaxonomyIsComplete(form: GuidedSessionEditorForm): boolean {
  if (!form.practice.trim()) return false;
  if (form.usesLibraryTopics) return true;
  return form.focus.trim().length >= 1;
}

export function buildGuidedSessionPatch(
  form: GuidedSessionEditorForm,
  baseline: GuidedSessionEditorForm,
): UpdateGuidedSessionDraftPayload {
  const patch: UpdateGuidedSessionDraftPayload = {};

  if (form.title.trim() !== baseline.title.trim()) {
    patch.title = form.title.trim();
  }
  if (form.description.trim() !== baseline.description.trim()) {
    patch.description = form.description.trim();
  }
  if (durationChanged(form, baseline)) {
    const minutes = Number(form.durationMm);
    const seconds = Number(form.durationSs);
    if (isValidEstimatedDurationMmSs(form.durationMm, form.durationSs)) {
      patch.duration = mmSsToDurationString(minutes, seconds);
    }
  }
  if (form.language !== baseline.language) patch.language = form.language;
  if (form.soundGender !== baseline.soundGender) patch.sound_gender = form.soundGender;
  if (form.difficulty !== baseline.difficulty) patch.difficulty = form.difficulty;
  if (taxonomyChanged(form, baseline)) {
    if (form.usesLibraryTopics) {
      const practiceChanged = form.practice !== baseline.practice;
      const topicsChanged = !libraryTopicsEqual(form.libraryTopics, baseline.libraryTopics);
      if (practiceChanged) {
        patch.primary_category = form.practice.trim();
      }
      if (topicsChanged || (practiceChanged && form.libraryTopicsKnown)) {
        patch.library_topic_codes = uniqueCodes(form.libraryTopics);
      }
    } else {
      const taxonomyPayload = buildGuidedSessionTaxonomyPayload(form.practice, form.focus);
      patch.primary_category = taxonomyPayload.primary_category;
      patch.sub_category_codes = taxonomyPayload.sub_category_codes;
      patch.category = taxonomyPayload.category;
    }
  }
  if (form.instructor.trim() !== baseline.instructor.trim()) {
    patch.instructor = form.instructor.trim();
  }
  if (form.environment.trim() !== baseline.environment.trim()) {
    patch.environment = form.environment.trim();
  }
  if (form.backgroundMusic.trim() !== baseline.backgroundMusic.trim()) {
    patch.background_music = form.backgroundMusic.trim();
  }
  if (form.backgroundMusicCreator.trim() !== baseline.backgroundMusicCreator.trim()) {
    patch.background_music_creator = form.backgroundMusicCreator.trim();
  }

  const nextTags = parseTagsText(form.tagsText);
  const baseTags = parseTagsText(baseline.tagsText);
  if (JSON.stringify(nextTags) !== JSON.stringify(baseTags)) {
    patch.tags = nextTags;
  }

  const nextSuitability = normalizeTimeSuitability(form.timeSuitability);
  if (!timeSuitabilityEqual(nextSuitability, baseline.timeSuitability)) {
    patch.time_suitability = nextSuitability;
  }

  return patch;
}
