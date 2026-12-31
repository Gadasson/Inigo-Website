import type { GuidedSessionEditorForm } from '@/lib/studio/guidedSessionEditorForm';
import type { LiveGuidedSessionPatch } from '@/lib/studio/liveGuidedSessionPatch';

export type LiveEditReviewEntry = {
  field: string;
  previous: string;
  next: string;
};

export type PublishedEditKind = 'metadata' | 'media' | 'combined' | 'none';

export function publishedEditKind(metadataChangeCount: number, mediaChangeCount: number): PublishedEditKind {
  if (metadataChangeCount > 0 && mediaChangeCount > 0) return 'combined';
  if (metadataChangeCount > 0) return 'metadata';
  if (mediaChangeCount > 0) return 'media';
  return 'none';
}

const FIELD_LABEL_KEYS: Record<string, string> = {
  title: 'title',
  description: 'description',
  instructor: 'instructor',
  environment: 'environment',
  background_music: 'backgroundMusic',
  background_music_creator: 'backgroundMusicCreator',
  tags: 'tags',
  difficulty: 'difficulty',
  category: 'focus',
  sound_gender: 'voice',
  time_suitability: 'timeSuitability',
  sub_category_codes: 'focus',
  library_topic_codes: 'libraryTopics',
  practice_start_audio_seconds: 'practiceStartAudioLabel',
  practice_start_video_seconds: 'practiceStartVideoLabel',
};

function display(value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'number' && Number.isFinite(value)) {
    const minutes = Math.floor(value / 60).toString().padStart(2, '0');
    const seconds = Math.floor(value % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }
  return String(value);
}

function previousValue(key: string, form: GuidedSessionEditorForm): unknown {
  switch (key) {
    case 'title': return form.title;
    case 'description': return form.description;
    case 'instructor': return form.instructor;
    case 'environment': return form.environment;
    case 'background_music': return form.backgroundMusic;
    case 'background_music_creator': return form.backgroundMusicCreator;
    case 'tags': return form.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean);
    case 'difficulty': return form.difficulty;
    case 'category': return form.focus;
    case 'sound_gender': return form.soundGender;
    case 'time_suitability': return form.timeSuitability;
    case 'sub_category_codes': return form.focus ? [form.focus] : [];
    case 'library_topic_codes': return form.libraryTopics;
    case 'practice_start_audio_seconds': return form.practiceStartAudioSeconds;
    case 'practice_start_video_seconds': return form.practiceStartVideoSeconds;
    default: return '';
  }
}

export function liveEditReviewEntries(
  patch: LiveGuidedSessionPatch & { description?: string },
  baseline: GuidedSessionEditorForm,
): LiveEditReviewEntry[] {
  return Object.entries(patch).map(([key, next]) => ({
    field: FIELD_LABEL_KEYS[key] ?? key,
    previous: display(previousValue(key, baseline)),
    next: display(next),
  }));
}
