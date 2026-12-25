import type {
  ContentReviewPermissions,
  ContentReviewStatus,
} from '@/lib/api/studioContentReview';
import {
  editorialAllowsReviewerMutations,
  isPostPublicationReviewStatus,
} from '@/lib/studio/contentReviewLifecycle';
import type {
  MetadataPatchBody,
  MetadataSafetyImpactResponse,
  MetadataValues,
} from '@/lib/api/studioContentReviewEditorial';
import {
  mmSsToDurationString,
  parseApiDurationToMmSsParts,
  totalSecondsToMmSsParts,
} from '@/lib/studio/formatDuration';

export const METADATA_MATERIAL_FIELDS = [
  'language',
  'description',
  'duration',
  'primary_category',
] as const;

export type MetadataEditorForm = {
  title: string;
  description: string;
  durationMm: string;
  durationSs: string;
  difficulty: string;
  category: string;
  primary_category: string;
  instructor: string;
  environment: string;
  background_music: string;
  background_music_creator: string;
  language: string;
  sound_gender: string;
  access_tier: string;
  tagsText: string;
  time_suitability: string[];
  practice_start_audio_seconds: string;
  practice_start_video_seconds: string;
  /** Mutually exclusive with library_topic_codes in PATCH. */
  classificationMode: 'library_topics' | 'sub_categories';
  sub_category_codes: string[];
  library_topic_codes: string[];
};

/** Gate mutations only via permitted_actions — never invent from can_review alone. */
export function canEditEditorialMetadata(
  permissions: ContentReviewPermissions | null | undefined,
): boolean {
  return permissions?.permitted_actions.edit_editorial_metadata === true;
}

export function canEditPracticeFlow(
  permissions: ContentReviewPermissions | null | undefined,
): boolean {
  return permissions?.permitted_actions.edit_practice_flow === true;
}

export function metadataEditableForLifecycle(
  status: ContentReviewStatus | null | undefined,
  editorialStatus?: string | null,
): boolean {
  return editorialAllowsReviewerMutations({
    editorialStatus,
    reviewStatus: status,
  });
}

export function metadataImpactRequiresExplicitSafetyConfirmation(
  impact: Pick<
    MetadataSafetyImpactResponse,
    'would_invalidate_safety_confirmation' | 'requires_safety_reconfirmation'
  >,
): boolean {
  return (
    impact.requires_safety_reconfirmation === true ||
    impact.would_invalidate_safety_confirmation === true
  );
}

/** `confirm_safety` is added only after an explicit reviewer confirmation. */
export function metadataPatchAfterExplicitSafetyConfirmation(
  patch: MetadataPatchBody,
  reviewStatus: string | null | undefined,
): MetadataPatchBody {
  const next = { ...patch };
  delete next.confirm_safety;
  if (isPostPublicationReviewStatus(reviewStatus)) {
    next.confirm_safety = true;
  }
  return next;
}

export function tagsToText(tags: string[]): string {
  return tags.join(', ');
}

export function parseTagsText(text: string): string[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function formFromMetadataValues(values: MetadataValues): MetadataEditorForm {
  const durationParts =
    values.duration_seconds != null && values.duration_seconds > 0
      ? totalSecondsToMmSsParts(values.duration_seconds)
      : parseApiDurationToMmSsParts(values.duration ?? undefined);
  const usesLibraryTopics = values.library_topic_codes.length > 0;
  return {
    title: values.title ?? '',
    description: values.description ?? '',
    durationMm: durationParts.mm,
    durationSs: durationParts.ss,
    difficulty: values.difficulty ?? '',
    category: values.category ?? '',
    primary_category: values.primary_category ?? '',
    instructor: values.instructor ?? '',
    environment: values.environment ?? '',
    background_music: values.background_music ?? '',
    background_music_creator: values.background_music_creator ?? '',
    language: values.language ?? '',
    sound_gender: values.sound_gender ?? '',
    access_tier: values.access_tier ?? '',
    tagsText: tagsToText(values.tags ?? []),
    time_suitability: [...(values.time_suitability ?? [])],
    practice_start_audio_seconds:
      values.practice_start_audio_seconds == null
        ? ''
        : String(values.practice_start_audio_seconds),
    practice_start_video_seconds:
      values.practice_start_video_seconds == null
        ? ''
        : String(values.practice_start_video_seconds),
    classificationMode: usesLibraryTopics ? 'library_topics' : 'sub_categories',
    sub_category_codes: [...(values.sub_category_codes ?? [])],
    library_topic_codes: [...(values.library_topic_codes ?? [])],
  };
}

function optionalSeconds(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, index) => item === b[index]);
}

/**
 * Build a PATCH body with only changed fields + expected_updated_at.
 * Never sends both classification code lists together.
 */
export function buildMetadataPatch(
  baseline: MetadataEditorForm,
  current: MetadataEditorForm,
  expectedUpdatedAt: string,
): MetadataPatchBody | null {
  const patch: MetadataPatchBody = { expected_updated_at: expectedUpdatedAt };
  let changed = false;

  const scalarKeys: Array<
    Exclude<
      keyof MetadataEditorForm,
      | 'durationMm'
      | 'durationSs'
      | 'tagsText'
      | 'time_suitability'
      | 'practice_start_audio_seconds'
      | 'practice_start_video_seconds'
      | 'classificationMode'
      | 'sub_category_codes'
      | 'library_topic_codes'
    >
  > = [
    'title',
    'description',
    'difficulty',
    'category',
    'primary_category',
    'instructor',
    'environment',
    'background_music',
    'background_music_creator',
    'language',
    'sound_gender',
    'access_tier',
  ];

  for (const key of scalarKeys) {
    if (current[key] !== baseline[key]) {
      switch (key) {
        case 'title':
          patch.title = current.title;
          break;
        case 'description':
          patch.description = current.description;
          break;
        case 'difficulty':
          patch.difficulty = current.difficulty;
          break;
        case 'category':
          patch.category = current.category;
          break;
        case 'primary_category':
          patch.primary_category = current.primary_category;
          break;
        case 'instructor':
          patch.instructor = current.instructor;
          break;
        case 'environment':
          patch.environment = current.environment;
          break;
        case 'background_music':
          patch.background_music = current.background_music;
          break;
        case 'background_music_creator':
          patch.background_music_creator = current.background_music_creator;
          break;
        case 'language':
          patch.language = current.language;
          break;
        case 'sound_gender':
          patch.sound_gender = current.sound_gender;
          break;
        case 'access_tier':
          patch.access_tier = current.access_tier;
          break;
        default:
          break;
      }
      changed = true;
    }
  }

  const baselineDuration = mmSsToDurationString(
    Number(baseline.durationMm) || 0,
    Number(baseline.durationSs) || 0,
  );
  const currentDuration = mmSsToDurationString(
    Number(current.durationMm) || 0,
    Number(current.durationSs) || 0,
  );
  if (currentDuration !== baselineDuration) {
    patch.duration = currentDuration;
    changed = true;
  }

  const baselineTags = parseTagsText(baseline.tagsText);
  const currentTags = parseTagsText(current.tagsText);
  if (!arraysEqual(baselineTags, currentTags)) {
    patch.tags = currentTags;
    changed = true;
  }

  if (!arraysEqual(baseline.time_suitability, current.time_suitability)) {
    patch.time_suitability = [...current.time_suitability];
    changed = true;
  }

  const baselineAudio = optionalSeconds(baseline.practice_start_audio_seconds);
  const currentAudio = optionalSeconds(current.practice_start_audio_seconds);
  if (baselineAudio !== currentAudio) {
    patch.practice_start_audio_seconds = currentAudio;
    changed = true;
  }

  const baselineVideo = optionalSeconds(baseline.practice_start_video_seconds);
  const currentVideo = optionalSeconds(current.practice_start_video_seconds);
  if (baselineVideo !== currentVideo) {
    patch.practice_start_video_seconds = currentVideo;
    changed = true;
  }

  const classificationChanged =
    baseline.classificationMode !== current.classificationMode ||
    !arraysEqual(baseline.sub_category_codes, current.sub_category_codes) ||
    !arraysEqual(baseline.library_topic_codes, current.library_topic_codes) ||
    baseline.primary_category !== current.primary_category;

  if (classificationChanged) {
    if (current.classificationMode === 'library_topics') {
      patch.library_topic_codes = [...current.library_topic_codes];
      // Never include sub_category_codes in the same request.
    } else {
      patch.sub_category_codes = [...current.sub_category_codes];
    }
    changed = true;
  }

  return changed ? patch : null;
}

export function metadataFormsEqual(a: MetadataEditorForm, b: MetadataEditorForm): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function choiceLabel(
  choices: Array<{ value: string; label_en: string; label_he?: string | null }> | undefined,
  value: string,
  locale: 'he' | 'en',
): string {
  const match = choices?.find((item) => item.value === value);
  if (!match) return value;
  if (locale === 'he') return match.label_he?.trim() || match.label_en || value;
  return match.label_en || value;
}
