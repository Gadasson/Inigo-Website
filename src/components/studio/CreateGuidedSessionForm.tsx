'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { createGuidedSessionDraft } from '@/lib/api/studioGuidedSessions';
import { generateSessionId } from '@/lib/studio/generateSessionId';
import { isValidEstimatedDurationMmSs, mmSsToDurationString } from '@/lib/studio/formatDuration';
import { parseStudioApiError, getStudioApiFieldErrors } from '@/lib/studio/parseStudioApiError';
import {
  applyAuthoringTaxonomyToForm,
  createDefaultGuidedSessionForm,
  guidedSessionTaxonomyIsComplete,
  parseTagsText,
  type GuidedSessionEditorForm,
} from '@/lib/studio/guidedSessionEditorForm';
import {
  applyPracticeSelectionToForm,
  applyPrimaryCategorySelectionToForm,
  buildGuidedSessionTaxonomyPayload,
  buildLibraryTopicCreateFields,
  getLibraryTopicsForPractice,
  toggleLibraryTopic,
} from '@/lib/studio/guidedSessionTaxonomy';
import { GUIDED_SESSION_CREATE_DEFAULTS } from '@/lib/studio/guidedSessionOptions';
import { normalizeTimeSuitability, type TimeSuitabilityValue } from '@/lib/studio/timeSuitability';
import { useGuidedSessionTaxonomy } from '@/hooks/useGuidedSessionTaxonomy';
import GuidedSessionFormFields from '@/components/studio/GuidedSessionFormFields';

function instructorFromUser(user: {
  displayName?: string | null;
  email?: string | null;
} | null): string {
  return (
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    user?.email ||
    'Creator'
  );
}

function applyTaxonomyDefaults(
  form: GuidedSessionEditorForm,
  practiceCode: string | undefined,
  focusCode: string | undefined,
): GuidedSessionEditorForm {
  return {
    ...form,
    practice: form.practice || practiceCode || '',
    focus: form.usesLibraryTopics ? form.focus : form.focus || focusCode || '',
  };
}

export default function CreateGuidedSessionForm() {
  const router = useRouter();
  const t = useTranslations('createForm');
  const tv = useTranslations('validation');
  const { user, getIdToken } = useAuth();
  const { taxonomy, loading: taxonomyLoading, error: taxonomyError } =
    useGuidedSessionTaxonomy();
  const [form, setForm] = useState<GuidedSessionEditorForm>(() =>
    createDefaultGuidedSessionForm(),
  );
  const topicMemoryRef = useRef<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeSuitabilityError, setTimeSuitabilityError] = useState<string | null>(null);
  const [createdSession, setCreatedSession] = useState<{ id: number; title: string } | null>(
    null,
  );

  useEffect(() => {
    if (!user) return;
    const suggested = instructorFromUser(user);
    setForm((prev) =>
      prev.instructor === '' || prev.instructor === 'Creator'
        ? { ...prev, instructor: suggested }
        : prev,
    );
  }, [user]);

  useEffect(() => {
    if (!taxonomy?.practices[0]) return;
    const firstPractice = taxonomy.practices[0];
    setForm((prev) => {
      const withTaxonomy = applyAuthoringTaxonomyToForm(prev, null, taxonomy);
      return applyTaxonomyDefaults(
        withTaxonomy,
        firstPractice.code,
        withTaxonomy.usesLibraryTopics ? undefined : firstPractice.subCategories[0]?.code,
      );
    });
  }, [taxonomy]);

  const onChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    setForm((prev) => {
      if (name === 'practice') {
        if (prev.usesLibraryTopics) {
          topicMemoryRef.current[prev.practice] = prev.libraryTopics;
          return applyPrimaryCategorySelectionToForm(
            prev,
            value,
            taxonomy,
            topicMemoryRef.current[value],
          );
        }
        return applyPracticeSelectionToForm(prev, value, taxonomy);
      }
      return { ...prev, [name]: value };
    });
  };

  const onLibraryTopicToggle = (code: string) => {
    setForm((prev) => {
      const available = getLibraryTopicsForPractice(taxonomy, prev.practice);
      const libraryTopics = toggleLibraryTopic(prev.libraryTopics, code, available);
      topicMemoryRef.current[prev.practice] = libraryTopics;
      return {
        ...prev,
        libraryTopics,
        libraryTopicsKnown: true,
      };
    });
  };

  const onTimeSuitabilityChange = (next: TimeSuitabilityValue[]) => {
    setTimeSuitabilityError(null);
    setForm((prev) => ({
      ...prev,
      timeSuitability: normalizeTimeSuitability(next),
    }));
  };

  const validate = (): string | null => {
    if (form.title.trim().length < 2) return tv('title');
    if (form.description.trim().length < 10) return tv('description');
    if (!isValidEstimatedDurationMmSs(form.durationMm, form.durationSs)) {
      return tv('duration');
    }
    if (!form.practice.trim()) {
      return form.usesLibraryTopics ? tv('primaryCategory') : tv('practice');
    }
    if (!guidedSessionTaxonomyIsComplete(form)) return tv('focus');
    if (form.instructor.trim().length < 1) return tv('instructor');
    if (form.environment.trim().length < 1) return tv('environment');
    if (form.backgroundMusic.trim().length < 1) return tv('backgroundMusic');
    return null;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTimeSuitabilityError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);

    try {
      const token = await getIdToken();
      const sessionId = generateSessionId(form.title.trim());
      const musicCreator = form.backgroundMusicCreator.trim();
      const libraryTopicFields = form.usesLibraryTopics
        ? buildLibraryTopicCreateFields(form.practice, form.libraryTopics)
        : null;
      const legacyTaxonomyFields = form.usesLibraryTopics
        ? null
        : buildGuidedSessionTaxonomyPayload(form.practice, form.focus);

      const draft = await createGuidedSessionDraft(
        {
          session_id: sessionId,
          title: form.title.trim(),
          description: form.description.trim(),
          duration: mmSsToDurationString(Number(form.durationMm), Number(form.durationSs)),
          difficulty: form.difficulty,
          category: libraryTopicFields?.category ?? legacyTaxonomyFields!.category,
          primary_category:
            libraryTopicFields?.primary_category ?? legacyTaxonomyFields!.primary_category,
          instructor: form.instructor.trim(),
          environment: form.environment.trim(),
          background_music: form.backgroundMusic.trim(),
          background_music_creator: musicCreator || undefined,
          language: form.language,
          sound_gender: form.soundGender,
          access_tier: GUIDED_SESSION_CREATE_DEFAULTS.access_tier,
          tags: parseTagsText(form.tagsText),
          ...(libraryTopicFields
            ? { library_topic_codes: libraryTopicFields.library_topic_codes }
            : { sub_category_codes: legacyTaxonomyFields!.sub_category_codes }),
          time_suitability: normalizeTimeSuitability(form.timeSuitability),
        },
        token,
      );

      setCreatedSession({ id: draft.id, title: draft.title.trim() || form.title.trim() });
    } catch (err) {
      const fieldErrors = getStudioApiFieldErrors(err);
      if (fieldErrors.time_suitability) {
        setTimeSuitabilityError(fieldErrors.time_suitability);
      } else {
        setError(parseStudioApiError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (createdSession) {
    return (
      <div className="studio-form-page">
        <header className="studio-form-page__header">
          <h1 className="studio-form-page__title">{t('successTitle')}</h1>
          <p className="studio-form-page__lede">{t('successBody', { title: createdSession.title })}</p>
        </header>

        <div className="studio-create-success">
          <div className="studio-create-success__actions">
            <button
              type="button"
              className="studio-form__submit"
              onClick={() =>
                router.push(
                  `/studio/guided-sessions/${createdSession.id}?section=media&welcome=1`,
                )
              }
            >
              {t('continueSetup')}
            </button>
            <button
              type="button"
              className="studio-create-success__secondary"
              onClick={() => router.push('/studio?tab=sessions')}
            >
              {t('backToStudio')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-form-page">
      <Link href="/studio" className="studio-form-page__back">
        <span className="studio-back-arrow" aria-hidden>
          ←
        </span>{' '}
        {t('back')}
      </Link>

      <header className="studio-form-page__header">
        <h1 className="studio-form-page__title">{t('title')}</h1>
        <p className="studio-form-page__lede">{t('lede')}</p>
      </header>

      <form onSubmit={onSubmit} noValidate>
        <GuidedSessionFormFields
          form={form}
          durationFromMedia={false}
          durationMediaSource={null}
          taxonomy={taxonomy}
          taxonomyLoading={taxonomyLoading}
          taxonomyError={taxonomyError}
          simplified
          timeSuitabilityError={timeSuitabilityError}
          onChange={onChange}
          onTimeSuitabilityChange={onTimeSuitabilityChange}
          onLibraryTopicToggle={onLibraryTopicToggle}
        />

        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="studio-form__actions">
          <button
            type="submit"
            className="studio-form__submit"
            disabled={submitting || taxonomyLoading}
          >
            {submitting ? t('submitBusy') : t('submit')}
          </button>
        </div>
      </form>
    </div>
  );
}
