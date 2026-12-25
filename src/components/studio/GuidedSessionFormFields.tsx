'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { GuidedSessionEditorForm } from '@/lib/studio/guidedSessionEditorForm';
import type { GuidedSessionFormFieldId } from '@/lib/studio/guidedSessionCapabilities';
import type { GuidedSessionDurationMediaSource } from '@/lib/studio/guidedSessionDuration';
import type {
  GuidedSessionTaxonomy,
  TaxonomyOption,
} from '@/lib/studio/guidedSessionTaxonomy';
import {
  getFocusOptionsForPractice,
  getLibraryTopicsForPractice,
} from '@/lib/studio/guidedSessionTaxonomy';
import { localizePrimaryCategoryLabel } from '@/lib/studio/guidedSessionTaxonomyLabels';
import GuidedSessionLibraryTopicsField from '@/components/studio/GuidedSessionLibraryTopicsField';
import {
  GUIDED_SESSION_DIFFICULTIES,
  GUIDED_SESSION_LANGUAGES,
  GUIDED_SESSION_SOUND_GENDERS,
} from '@/lib/studio/guidedSessionOptions';
import StudioFieldLabel from '@/components/studio/StudioFieldLabel';
import GuidedSessionDurationField from '@/components/studio/GuidedSessionDurationField';
import GuidedSessionTimeSuitabilityField from '@/components/studio/GuidedSessionTimeSuitabilityField';
import type { TimeSuitabilityValue } from '@/lib/studio/timeSuitability';

type Props = {
  form: GuidedSessionEditorForm;
  durationFromMedia: boolean;
  durationMediaSource: GuidedSessionDurationMediaSource | null;
  taxonomy: GuidedSessionTaxonomy | null;
  taxonomyLoading: boolean;
  taxonomyError?: string | null;
  disabled?: boolean;
  /** Per-field lock. When omitted, `disabled` applies to every field. */
  isFieldDisabled?: (field: GuidedSessionFormFieldId) => boolean;
  simplified?: boolean;
  defaultsNote?: string | null;
  instructorLocked?: boolean;
  timeSuitabilityError?: string | null;
  categoryChangeNotice?: string | null;
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => void;
  onTimeSuitabilityChange: (next: TimeSuitabilityValue[]) => void;
  onLibraryTopicToggle?: (code: string) => void;
};

const LANGUAGE_LABEL_KEYS: Record<string, string> = {
  en: 'languageEn',
  he: 'languageHe',
};

const VOICE_LABEL_KEYS: Record<string, string> = {
  male: 'voiceMale',
  female: 'voiceFemale',
  neutral: 'voiceNeutral',
};

const DIFFICULTY_LABEL_KEYS: Record<string, string> = {
  beginner: 'difficultyBeginner',
  intermediate: 'difficultyIntermediate',
  advanced: 'difficultyAdvanced',
};

function taxonomySelectDisabled(
  disabled: boolean,
  taxonomyLoading: boolean,
  optionsCount: number,
): boolean {
  return disabled || taxonomyLoading || optionsCount === 0;
}

function withCurrentTaxonomyOption(
  options: TaxonomyOption[],
  currentCode: string,
): TaxonomyOption[] {
  if (!currentCode || options.some((option) => option.code === currentCode)) {
    return options;
  }
  return [{ code: currentCode, label: currentCode }, ...options];
}

export default function GuidedSessionFormFields({
  form,
  durationFromMedia,
  durationMediaSource,
  taxonomy,
  taxonomyLoading,
  taxonomyError = null,
  disabled = false,
  isFieldDisabled,
  simplified = false,
  defaultsNote,
  instructorLocked = false,
  timeSuitabilityError = null,
  categoryChangeNotice = null,
  onChange,
  onTimeSuitabilityChange,
  onLibraryTopicToggle,
}: Props) {
  const t = useTranslations('createForm');
  const tf = useTranslations('fields');
  const to = useTranslations('options');
  const locale = useLocale();

  const fieldLocked = (field: GuidedSessionFormFieldId) =>
    isFieldDisabled ? isFieldDisabled(field) : disabled;

  const usesLibraryTopics = Boolean(taxonomy?.libraryTopicsSupported || form.usesLibraryTopics);
  const practices = withCurrentTaxonomyOption(taxonomy?.practices ?? [], form.practice);
  const practiceFocuses = getFocusOptionsForPractice(taxonomy, form.practice);
  const focuses = withCurrentTaxonomyOption(practiceFocuses, form.focus);
  const libraryTopics = getLibraryTopicsForPractice(taxonomy, form.practice);
  const focusLocked = fieldLocked('focus');
  const topicsLocked = fieldLocked('libraryTopics');
  const focusSelectDisabled =
    focusLocked ||
    taxonomyLoading ||
    !form.practice.trim() ||
    practiceFocuses.length === 0;

  const titleField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="title">{tf('title')}</StudioFieldLabel>
      <input
        id="title"
        name="title"
        type="text"
        value={form.title}
        onChange={onChange}
        disabled={fieldLocked('title')}
        autoComplete="off"
        placeholder={tf('titlePlaceholder')}
      />
    </div>
  );

  const descriptionField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="description" hintKey="description">
        {tf('description')}
      </StudioFieldLabel>
      <textarea
        id="description"
        name="description"
        rows={4}
        value={form.description}
        onChange={onChange}
        disabled={fieldLocked('description')}
        placeholder={tf('descriptionPlaceholder')}
      />
    </div>
  );

  const durationField = (
    <GuidedSessionDurationField
      durationMm={form.durationMm}
      durationSs={form.durationSs}
      isFromMedia={durationFromMedia}
      mediaSource={durationMediaSource}
      disabled={fieldLocked('duration')}
      onChange={onChange}
    />
  );

  const languageField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="language">{tf('language')}</StudioFieldLabel>
      <select
        id="language"
        name="language"
        value={form.language}
        onChange={onChange}
        disabled={fieldLocked('language')}
      >
        {GUIDED_SESSION_LANGUAGES.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {to(LANGUAGE_LABEL_KEYS[opt.value] ?? opt.value)}
          </option>
        ))}
      </select>
    </div>
  );

  const voiceField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="soundGender" hintKey="voice">
        {tf('voice')}
      </StudioFieldLabel>
      <select
        id="soundGender"
        name="soundGender"
        value={form.soundGender}
        onChange={onChange}
        disabled={fieldLocked('soundGender')}
      >
        {GUIDED_SESSION_SOUND_GENDERS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {to(VOICE_LABEL_KEYS[opt.value] ?? opt.value)}
          </option>
        ))}
      </select>
    </div>
  );

  const difficultyField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="difficulty" hintKey="difficulty">
        {tf('difficulty')}
      </StudioFieldLabel>
      <select
        id="difficulty"
        name="difficulty"
        value={form.difficulty}
        onChange={onChange}
        disabled={fieldLocked('difficulty')}
      >
        {GUIDED_SESSION_DIFFICULTIES.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {to(DIFFICULTY_LABEL_KEYS[opt.value] ?? opt.value)}
          </option>
        ))}
      </select>
    </div>
  );

  const practiceField = (
    <div className="studio-form__field">
      <StudioFieldLabel
        htmlFor="practice"
        hintKey={usesLibraryTopics ? 'primaryCategory' : 'practice'}
      >
        {usesLibraryTopics ? tf('primaryCategory') : tf('practice')}
      </StudioFieldLabel>
      <select
        id="practice"
        name="practice"
        value={form.practice}
        onChange={onChange}
        disabled={taxonomySelectDisabled(fieldLocked('practice'), taxonomyLoading, practices.length)}
      >
        {!form.practice ? (
          <option value="">
            {taxonomyLoading
              ? tf('loadingPractices')
              : usesLibraryTopics
                ? tf('selectPrimaryCategory')
                : tf('selectPractice')}
          </option>
        ) : null}
        {practices.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {usesLibraryTopics
              ? localizePrimaryCategoryLabel(
                  opt.code,
                  opt.label,
                  locale,
                  opt.translationKey,
                )
              : opt.label}
          </option>
        ))}
      </select>
    </div>
  );

  const focusField = (
    <div className="studio-form__field">
      <StudioFieldLabel htmlFor="focus" hintKey="focus">
        {tf('focus')}
      </StudioFieldLabel>
      <select
        id="focus"
        name="focus"
        value={form.focus}
        onChange={onChange}
        disabled={focusSelectDisabled}
      >
        {!form.focus ? (
          <option value="">
            {!form.practice.trim()
              ? tf('selectPracticeFirst')
              : taxonomyLoading
                ? tf('loadingFocus')
                : practiceFocuses.length === 0
                  ? tf('noFocus')
                  : tf('selectFocus')}
          </option>
        ) : null}
        {focuses.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );

  const libraryTopicsField = usesLibraryTopics ? (
    <GuidedSessionLibraryTopicsField
      topics={libraryTopics}
      selected={form.libraryTopics}
      disabled={topicsLocked || taxonomyLoading || !form.practice.trim()}
      onToggle={(code) => onLibraryTopicToggle?.(code)}
    />
  ) : null;

  const taxonomyErrorBlock = taxonomyError ? (
    <p className="studio-form__error" role="alert">
      {taxonomyError}
    </p>
  ) : null;

  const categoryNoticeBlock = categoryChangeNotice ? (
    <p className="studio-form__section-note">{categoryChangeNotice}</p>
  ) : null;

  const timeSuitabilityField = (
    <GuidedSessionTimeSuitabilityField
      value={form.timeSuitability}
      disabled={fieldLocked('timeSuitability')}
      error={timeSuitabilityError}
      onChange={onTimeSuitabilityChange}
    />
  );

  if (simplified) {
    return (
      <div className="studio-form">
        {titleField}
        {descriptionField}

        {usesLibraryTopics ? (
          <>
            {practiceField}
            {libraryTopicsField}
          </>
        ) : (
          <div className="studio-form__row">
            {practiceField}
            {focusField}
          </div>
        )}
        {taxonomyErrorBlock}
        {categoryNoticeBlock}

        <div className="studio-form__row">
          {voiceField}
          {languageField}
        </div>

        {durationField}

        {timeSuitabilityField}

        {defaultsNote === null ? null : (
          <p className="studio-form__section-note">{defaultsNote ?? t('defaultsNote')}</p>
        )}
      </div>
    );
  }

  return (
    <div className="studio-form">
      {titleField}
      {descriptionField}

      <div className="studio-form__row">
        {durationField}
        {languageField}
      </div>

      <div className="studio-form__row">
        {voiceField}
        {difficultyField}
      </div>

      {usesLibraryTopics ? (
        <>
          {practiceField}
          {libraryTopicsField}
        </>
      ) : (
        <div className="studio-form__row">
          {practiceField}
          {focusField}
        </div>
      )}

      {taxonomyErrorBlock}
      {categoryNoticeBlock}

      {timeSuitabilityField}

      <div className="studio-form__field">
        <StudioFieldLabel htmlFor="instructor" hintKey="instructor">
          {tf('instructor')}
        </StudioFieldLabel>
        <input
          id="instructor"
          name="instructor"
          type="text"
          value={form.instructor}
          onChange={onChange}
          disabled={fieldLocked('instructor') || instructorLocked}
          autoComplete="off"
        />
      </div>

      <div className="studio-form__row">
        <div className="studio-form__field">
          <StudioFieldLabel htmlFor="environment" hintKey="environment">
            {tf('environment')}
          </StudioFieldLabel>
          <input
            id="environment"
            name="environment"
            type="text"
            value={form.environment}
            onChange={onChange}
            disabled={fieldLocked('environment')}
            autoComplete="off"
            placeholder={tf('environmentPlaceholder')}
          />
        </div>

        <div className="studio-form__field">
          <StudioFieldLabel htmlFor="backgroundMusic" hintKey="backgroundMusic">
            {tf('backgroundMusic')}
          </StudioFieldLabel>
          <input
            id="backgroundMusic"
            name="backgroundMusic"
            type="text"
            value={form.backgroundMusic}
            onChange={onChange}
            disabled={fieldLocked('backgroundMusic')}
            autoComplete="off"
            placeholder={tf('backgroundMusicPlaceholder')}
          />
        </div>
      </div>

      <div className="studio-form__field">
        <StudioFieldLabel htmlFor="backgroundMusicCreator" hintKey="backgroundMusicCreator">
          {tf('backgroundMusicCreator')}
        </StudioFieldLabel>
        <input
          id="backgroundMusicCreator"
          name="backgroundMusicCreator"
          type="text"
          value={form.backgroundMusicCreator}
          onChange={onChange}
          disabled={fieldLocked('backgroundMusicCreator')}
          autoComplete="off"
          placeholder={tf('backgroundMusicCreatorPlaceholder')}
        />
      </div>

      <div className="studio-form__field">
        <StudioFieldLabel htmlFor="tagsText" hintKey="tags">
          {tf('tags')}
        </StudioFieldLabel>
        <input
          id="tagsText"
          name="tagsText"
          type="text"
          value={form.tagsText}
          onChange={onChange}
          disabled={fieldLocked('tags')}
          autoComplete="off"
          placeholder={tf('tagsPlaceholder')}
        />
      </div>
    </div>
  );
}
