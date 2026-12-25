'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  createGuidedSessionDraft,
  parseStudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import {
  buildOnBehalfCreateFields,
  createGuidedSessionDraftOnBehalf,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { generateSessionId } from '@/lib/studio/generateSessionId';
import { isValidEstimatedDurationMmSs, mmSsToDurationString } from '@/lib/studio/formatDuration';
import { parseStudioApiError, getStudioApiFieldErrors } from '@/lib/studio/parseStudioApiError';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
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
import {
  canCreateGuidedSessionForSelf,
  clearPersistedCreateDraft,
  createShouldSendOnBehalfOwnership,
  defaultOwnershipSelection,
  defaultOwnershipSelectionForAccess,
  instructorNameForCreate,
  ownershipSelectionError,
  readPersistedCreateDraft,
  shouldShowOwnershipPicker,
  writePersistedCreateDraft,
  type OwnershipSelection,
} from '@/lib/studio/guidedSessionOnBehalf';
import { useGuidedSessionTaxonomy } from '@/hooks/useGuidedSessionTaxonomy';
import GuidedSessionFormFields from '@/components/studio/GuidedSessionFormFields';
import GuidedSessionOwnershipPicker from '@/components/studio/guided-session/GuidedSessionOwnershipPicker';
import GuidedSessionInstructorPicker from '@/components/studio/guided-session/GuidedSessionInstructorPicker';
import GuidedSessionInstructorIdentityCard from '@/components/studio/guided-session/GuidedSessionInstructorIdentityCard';
import GuidedSessionPlatformNote from '@/components/studio/guided-session/GuidedSessionPlatformNote';
import GuidedSessionOwnershipIndicator from '@/components/studio/guided-session/GuidedSessionOwnershipIndicator';
import GuidedSessionOnBehalfRecovery from '@/components/studio/guided-session/GuidedSessionOnBehalfRecovery';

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

function formHasUnsavedWork(form: GuidedSessionEditorForm, selection: OwnershipSelection): boolean {
  return Boolean(
    form.title.trim() ||
      form.description.trim() ||
      form.practice.trim() ||
      selection.kind !== 'self',
  );
}

export default function CreateGuidedSessionForm() {
  const router = useRouter();
  const t = useTranslations('createForm');
  const tv = useTranslations('validation');
  const tOnBehalf = useTranslations('onBehalf');
  const { user, getIdToken } = useAuth();
  const { guidedSessionOnBehalf, capabilities, refresh } = useStudioAccess();
  const onBehalfEnabled = shouldShowOwnershipPicker(guidedSessionOnBehalf);
  const canCreateForSelf = canCreateGuidedSessionForSelf(
    capabilities.guided_sessions,
    guidedSessionOnBehalf,
  );
  const { taxonomy, loading: taxonomyLoading, error: taxonomyError } =
    useGuidedSessionTaxonomy();
  const [form, setForm] = useState<GuidedSessionEditorForm>(() =>
    createDefaultGuidedSessionForm(),
  );
  const [selection, setSelection] = useState<OwnershipSelection>(() =>
    defaultOwnershipSelectionForAccess({ canCreateForSelf }),
  );
  const [changingInstructor, setChangingInstructor] = useState(false);
  const [authorizationLost, setAuthorizationLost] = useState(false);
  const topicMemoryRef = useRef<Record<string, string[]>>({});
  const restoredRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeSuitabilityError, setTimeSuitabilityError] = useState<string | null>(null);
  const [createdSession, setCreatedSession] = useState<{ id: number; title: string } | null>(
    null,
  );

  useEffect(() => {
    if (!user || restoredRef.current) return;
    restoredRef.current = true;
    const persisted = readPersistedCreateDraft(user.uid);
    if (!persisted) return;
    setForm((prev) => ({ ...prev, ...(persisted.form as Partial<GuidedSessionEditorForm>) }));
    if (persisted.selection?.kind) {
      if (onBehalfEnabled && !canCreateForSelf && persisted.selection.kind === 'self') {
        setSelection({ kind: 'instructor', instructor: null });
      } else {
        setSelection(persisted.selection);
      }
    }
  }, [canCreateForSelf, onBehalfEnabled, user]);

  useEffect(() => {
    if (!user) return;
    const suggested = instructorFromUser(user);
    setForm((prev) => {
      if (selection.kind !== 'self') return prev;
      return prev.instructor === '' || prev.instructor === 'Creator'
        ? { ...prev, instructor: suggested }
        : prev;
    });
  }, [user, selection.kind]);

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

  useEffect(() => {
    const selfName = instructorFromUser(user);
    setForm((prev) => ({
      ...prev,
      instructor: instructorNameForCreate({
        selection,
        selfInstructorName: selfName,
        platformDisplayName: guidedSessionOnBehalf.platformDisplayName,
      }),
    }));
  }, [guidedSessionOnBehalf.platformDisplayName, selection, user]);

  useEffect(() => {
    if (!user) return;
    writePersistedCreateDraft(user.uid, { selection, form: form as unknown as Record<string, unknown> });
  }, [form, selection, user]);

  const createDirty = !createdSession && formHasUnsavedWork(form, selection);
  useStudioUnsavedFlag('guided-session-create', createDirty);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!createDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [createDirty]);

  useEffect(() => {
    if (!onBehalfEnabled && selection.kind !== 'self') {
      setAuthorizationLost(true);
    }
  }, [onBehalfEnabled, selection.kind]);

  useEffect(() => {
    if (onBehalfEnabled && !canCreateForSelf && selection.kind === 'self') {
      setSelection({ kind: 'instructor', instructor: null });
    }
  }, [canCreateForSelf, onBehalfEnabled, selection.kind]);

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

  const onOwnershipChange = (kind: OwnershipSelection['kind']) => {
    setError(null);
    setAuthorizationLost(false);
    setChangingInstructor(kind === 'instructor');
    setSelection((prev) => ({
      kind,
      instructor: kind === 'instructor' ? prev.instructor : null,
    }));
  };

  const validate = (): string | null => {
    if (onBehalfEnabled && ownershipSelectionError(selection, true)) {
      return tOnBehalf('instructorRequired');
    }
    if (onBehalfEnabled && !canCreateForSelf && selection.kind === 'self') {
      return tOnBehalf('instructorRequired');
    }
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

    if (authorizationLost && selection.kind !== 'self') {
      setError(tOnBehalf('recoveryBody'));
      return;
    }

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
      const instructorName = instructorNameForCreate({
        selection,
        selfInstructorName: instructorFromUser(user),
        platformDisplayName: guidedSessionOnBehalf.platformDisplayName,
      });

      const payload = {
        session_id: sessionId,
        title: form.title.trim(),
        description: form.description.trim(),
        duration: mmSsToDurationString(Number(form.durationMm), Number(form.durationSs)),
        difficulty: form.difficulty,
        category: libraryTopicFields?.category ?? legacyTaxonomyFields!.category,
        primary_category:
          libraryTopicFields?.primary_category ?? legacyTaxonomyFields!.primary_category,
        instructor: instructorName,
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
      };

      let draft;
      if (createShouldSendOnBehalfOwnership(guidedSessionOnBehalf, selection)) {
        const fields = buildOnBehalfCreateFields({
          kind: selection.kind,
          instructorGuideId: selection.instructor?.guideId ?? null,
        });
        if (!fields) {
          setError(tOnBehalf('instructorRequired'));
          return;
        }
        const response = await createGuidedSessionDraftOnBehalf(
          payload,
          fields,
          guidedSessionOnBehalf,
          token,
        );
        draft = parseStudioGuidedSession(response);
        if (!draft) throw new StudioApiError('Invalid session payload.', 500, response);
      } else {
        draft = await createGuidedSessionDraft(payload, token);
      }

      if (user) clearPersistedCreateDraft(user.uid);
      setCreatedSession({ id: draft.id, title: draft.title.trim() || form.title.trim() });
    } catch (err) {
      if (err instanceof StudioApiError && (err.status === 401 || err.status === 403)) {
        setAuthorizationLost(true);
        refresh();
        setError(null);
      } else {
        const fieldErrors = getStudioApiFieldErrors(err);
        if (fieldErrors.time_suitability) {
          setTimeSuitabilityError(fieldErrors.time_suitability);
        } else {
          setError(parseStudioApiError(err));
        }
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

  const showPicker = onBehalfEnabled && !authorizationLost;
  const showInstructorSearch =
    showPicker && selection.kind === 'instructor' && (!selection.instructor || changingInstructor);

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
        {showPicker ? (
          <GuidedSessionOwnershipPicker
            value={selection.kind}
            disabled={submitting}
            allowSelf={canCreateForSelf}
            onChange={onOwnershipChange}
          />
        ) : null}

        {authorizationLost && selection.kind !== 'self' ? (
          <GuidedSessionOnBehalfRecovery
            allowSelf={canCreateForSelf}
            onUseMyself={() => {
              setAuthorizationLost(false);
              setSelection(defaultOwnershipSelection());
              setChangingInstructor(false);
            }}
          />
        ) : null}

        {showInstructorSearch ? (
          <GuidedSessionInstructorPicker
            access={guidedSessionOnBehalf}
            disabled={submitting}
            onAuthorizationLost={() => setAuthorizationLost(true)}
            onSelect={(instructor) => {
              setSelection({ kind: 'instructor', instructor });
              setChangingInstructor(false);
            }}
          />
        ) : null}

        {showPicker && selection.kind === 'instructor' && selection.instructor && !changingInstructor ? (
          <GuidedSessionInstructorIdentityCard
            instructor={selection.instructor}
            onChange={() => setChangingInstructor(true)}
          />
        ) : null}

        {showPicker && selection.kind === 'platform' ? <GuidedSessionPlatformNote /> : null}

        {showPicker &&
        (selection.kind === 'platform' ||
          (selection.kind === 'instructor' && selection.instructor && !changingInstructor)) ? (
          <GuidedSessionOwnershipIndicator
            ownership={{
              kind: selection.kind,
              locked: false,
              instructor: selection.instructor,
            }}
            platformDisplayName={guidedSessionOnBehalf.platformDisplayName}
          />
        ) : null}

        <GuidedSessionFormFields
          form={form}
          durationFromMedia={false}
          durationMediaSource={null}
          taxonomy={taxonomy}
          taxonomyLoading={taxonomyLoading}
          taxonomyError={taxonomyError}
          simplified
          defaultsNote={showPicker && selection.kind !== 'self' ? t('defaultsNoteOnBehalf') : undefined}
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
