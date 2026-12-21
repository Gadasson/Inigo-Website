'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import ContentReviewMediaPreview from '@/components/studio/content-review/ContentReviewMediaPreview';
import ContentReviewMetadataStep from '@/components/studio/content-review/ContentReviewMetadataStep';
import ContentReviewPracticeFlowStep from '@/components/studio/content-review/ContentReviewPracticeFlowStep';
import ContentReviewReadinessPanel from '@/components/studio/content-review/ContentReviewReadinessPanel';
import ContentReviewSafetyStep from '@/components/studio/content-review/ContentReviewSafetyStep';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
  fetchContentReviewSession,
  parseContentReviewApiFailure,
  type ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import type { EditorialMetadataResponse } from '@/lib/api/studioContentReviewEditorial';
import type { PracticeFlowResponse } from '@/lib/api/studioContentReviewEditorial';
import {
  creatorDisplayName,
  formatContentReviewDuration,
  humanizeToken,
  resolveContentReviewReturnTo,
  reviewStatusLabelKey,
} from '@/lib/studio/contentReviewEditor';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  CONTENT_REVIEW_STEPS,
  CONTENT_REVIEW_STEP_LABEL_KEYS,
  parseContentReviewStep,
  type ContentReviewStepId,
} from '@/lib/studio/contentReviewSteps';
import {
  isContentReviewWorkspaceDirty,
  nextSessionConcurrencyToken,
} from '@/lib/studio/contentReviewWorkspace';

type Props = {
  sessionId: string;
};

function MetaRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="studio-cr-meta__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function ContentReviewWorkspace({ sessionId }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { getIdToken } = useAuth();
  const [detail, setDetail] = useState<ContentReviewSessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [step, setStep] = useState<ContentReviewStepId>(() =>
    parseContentReviewStep(searchParams.get('step')),
  );
  const [concurrencyToken, setConcurrencyToken] = useState('');
  const [dirtyDetails, setDirtyDetails] = useState(false);
  const [dirtyPractice, setDirtyPractice] = useState(false);
  const [dirtySafety, setDirtySafety] = useState(false);
  const [pendingStep, setPendingStep] = useState<ContentReviewStepId | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const backHref = resolveContentReviewReturnTo(searchParams.get('returnTo'));
  const anyDirty = isContentReviewWorkspaceDirty({
    details: dirtyDetails,
    practice: dirtyPractice,
    safety: dirtySafety,
  });

  useEffect(() => {
    const next = parseContentReviewStep(searchParams.get('step'));
    setStep(next);
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setForbidden(false);
      setNotFound(false);
      try {
        const token = await getIdToken();
        const payload = await fetchContentReviewSession(sessionId, token);
        if (cancelled) return;
        setDetail(payload);
        setConcurrencyToken(payload.publication.updated_at ?? '');
      } catch (err) {
        if (cancelled) return;
        const failure = parseContentReviewApiFailure(err);
        if (failure.status === 403 || failure.code === 'permission_denied') {
          setForbidden(true);
        } else if (failure.status === 404 || failure.code === 'not_found') {
          setNotFound(true);
        }
        setError(failure.detail);
        setDetail(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, sessionId, reloadKey]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!anyDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  const requestStepChange = useCallback(
    (next: ContentReviewStepId) => {
      if (next === step) return;
      if (anyDirty) {
        setPendingHref(null);
        setPendingStep(next);
        setLeaveOpen(true);
        return;
      }
      setStep(next);
    },
    [anyDirty, step],
  );

  const requestLeaveWorkspace = useCallback(
    (href: string) => {
      if (!anyDirty) {
        router.push(href);
        return;
      }
      setPendingStep(null);
      setPendingHref(href);
      setLeaveOpen(true);
    },
    [anyDirty, router],
  );

  const applyMetadataSaved = useCallback((payload: EditorialMetadataResponse) => {
    setConcurrencyToken(payload.concurrency.expected_updated_at);
    setDetail((current) => {
      if (!current) return current;
      return {
        ...current,
        creator_metadata: {
          ...current.creator_metadata,
          title: payload.values.title,
          description: payload.values.description,
          duration: payload.values.duration,
          duration_minutes: payload.values.duration_minutes,
          duration_seconds: payload.values.duration_seconds,
          difficulty: payload.values.difficulty,
          access_tier: payload.values.access_tier,
          category: payload.values.category,
          primary_category: payload.values.primary_category,
          instructor: payload.values.instructor,
          environment: payload.values.environment,
          background_music: payload.values.background_music,
          background_music_creator: payload.values.background_music_creator,
          language: payload.values.language,
          sound_gender: payload.values.sound_gender,
          tags: payload.values.tags,
          time_suitability: payload.values.time_suitability,
          practice_start_audio_seconds: payload.values.practice_start_audio_seconds,
          practice_start_video_seconds: payload.values.practice_start_video_seconds,
        },
        editorial_metadata: {
          ...current.editorial_metadata,
          access_tier: payload.values.access_tier,
        },
        taxonomy: {
          ...current.taxonomy,
          primary_category: payload.values.primary_category,
          category: payload.values.category,
          sub_category_codes: payload.values.sub_category_codes,
          library_topic_codes: payload.values.library_topic_codes,
        },
        safety: {
          ...current.safety,
          safety_review_state:
            payload.safety_invalidation?.current_safety_review_state ??
            payload.safety.safety_review_state ??
            current.safety.safety_review_state,
          safety_reviewed_at:
            payload.safety.safety_reviewed_at ?? current.safety.safety_reviewed_at,
        },
        readiness: payload.readiness,
        publication: {
          ...current.publication,
          updated_at: payload.concurrency.expected_updated_at,
        },
        permissions: payload.permissions,
      };
    });
  }, []);

  const applyPracticeFlowSaved = useCallback((payload: PracticeFlowResponse) => {
    setConcurrencyToken(payload.concurrency.expected_updated_at);
    setDetail((current) => {
      if (!current) return current;
      return {
        ...current,
        practice_flow: {
          ...current.practice_flow,
          flow_curation_state: payload.values.flow_curation_state,
          flow_eligible: payload.values.flow_eligible,
          flow_roles: payload.values.flow_roles,
          energy_direction: payload.values.energy_direction,
          intensity: payload.values.intensity,
          recommended_next_categories: payload.values.recommended_next_categories,
          avoid_after_categories: payload.values.avoid_after_categories,
          recommended_next_session_ids: payload.values.recommended_next_session_ids,
        },
        readiness: payload.readiness,
        publication: {
          ...current.publication,
          updated_at: payload.concurrency.expected_updated_at,
        },
        permissions: payload.permissions,
      };
    });
  }, []);

  const applySafetyUpdated = useCallback(
    (payload: {
      assignments: ContentReviewSessionDetail['safety']['assignments'];
      safety_review_state: string | null;
      safety_reviewed_at: string | null;
      catalog_revision: number | null;
      readiness: ContentReviewSessionDetail['readiness'];
      session_updated_at?: string | null;
    }) => {
      setConcurrencyToken((current) =>
        nextSessionConcurrencyToken(current, payload.session_updated_at),
      );
      setDetail((current) => {
        if (!current) return current;
        const nextUpdatedAt = nextSessionConcurrencyToken(
          current.publication.updated_at ?? '',
          payload.session_updated_at,
        );
        return {
          ...current,
          safety: {
            ...current.safety,
            assignments: payload.assignments,
            safety_review_state: payload.safety_review_state,
            safety_reviewed_at: payload.safety_reviewed_at,
            active_assignment_count: payload.assignments.length,
            catalog_revision: payload.catalog_revision,
          },
          readiness: payload.readiness,
          publication: {
            ...current.publication,
            updated_at: nextUpdatedAt || current.publication.updated_at,
          },
        };
      });
    },
    [],
  );

  const title = detail?.creator_metadata.title?.trim() || t('untitled');
  const creator = creatorDisplayName(detail?.creator);
  const duration = formatContentReviewDuration(
    detail?.creator_metadata.duration_minutes,
    detail?.creator_metadata.duration_seconds,
  );
  const updated = formatSessionDate(detail?.publication.updated_at ?? undefined, locale);

  const stepContent = useMemo(() => {
    if (!detail) return null;
    const meta = detail.creator_metadata;
    const languageLabel =
      meta.language === 'he' ? t('languageHe') : meta.language === 'en' ? t('languageEn') : meta.language;

    if (step === 'preview') {
      return (
        <div className="studio-cr-step">
          <h2 className="studio-cr-step__title">{t('steps.preview')}</h2>
          <p className="studio-cr-step__lede">{t('previewLede')}</p>
          {meta.description ? (
            <p className="studio-cr-prose">{meta.description}</p>
          ) : (
            <p className="studio-cr-empty-inline">{t('noDescription')}</p>
          )}
          <dl className="studio-cr-meta">
            <MetaRow label={t('fields.instructor')} value={meta.instructor} />
            <MetaRow label={t('fields.duration')} value={duration} />
            <MetaRow label={t('fields.language')} value={languageLabel} />
            <MetaRow label={t('fields.difficulty')} value={humanizeToken(meta.difficulty)} />
            <MetaRow label={t('fields.environment')} value={humanizeToken(meta.environment)} />
            <MetaRow
              label={t('fields.backgroundMusic')}
              value={
                [meta.background_music, meta.background_music_creator]
                  .filter(Boolean)
                  .join(' · ') || null
              }
            />
          </dl>
        </div>
      );
    }

    if (step === 'details' || step === 'safety' || step === 'practice') {
      return null;
    }

    return (
      <div className="studio-cr-step">
        <h2 className="studio-cr-step__title">{t('steps.summary')}</h2>
        <p className="studio-cr-step__lede">{t('summaryLede')}</p>
        <dl className="studio-cr-meta">
          <MetaRow
            label={t('fields.reviewStatus')}
            value={t(reviewStatusLabelKey(detail.review_status))}
          />
          <MetaRow
            label={t('fields.publicationAvailable')}
            value={
              detail.publication.is_available === true
                ? t('yes')
                : detail.publication.is_available === false
                  ? t('no')
                  : null
            }
          />
          <MetaRow
            label={t('fields.publishedAt')}
            value={formatSessionDate(detail.publication.published_at ?? undefined, locale)}
          />
          <MetaRow label={t('lastUpdatedLabel')} value={updated} />
        </dl>
        {detail.review_scope.note ? (
          <p className="studio-cr-phase-note">{detail.review_scope.note}</p>
        ) : (
          <p className="studio-cr-phase-note">{t('summaryScopeNote')}</p>
        )}
        <ContentReviewReadinessPanel readiness={detail.readiness} onNavigate={requestStepChange} />
        <p className="studio-cr-phase-note">{t('summaryReadOnlyNote')}</p>
      </div>
    );
  }, [detail, duration, locale, requestStepChange, step, t, updated]);

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <p className="studio-session-list__status" role="status">
            {t('loadingSession')}
          </p>
        </div>
      </main>
    );
  }

  if (forbidden || notFound || error || !detail) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <Link href={backHref} className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('backToQueue')}
          </Link>
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">
              {forbidden
                ? t('forbiddenTitle')
                : notFound
                  ? t('notFoundTitle')
                  : t('errorTitle')}
            </p>
            <p className="studio-session-list__empty-text">
              {error ??
                (forbidden ? t('forbiddenBody') : notFound ? t('notFoundBody') : t('errorBody'))}
            </p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page">
        <Link
          href={backHref}
          className="studio-form-page__back"
          onClick={(event) => {
            if (!anyDirty) return;
            event.preventDefault();
            requestLeaveWorkspace(backHref);
          }}
        >
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToQueue')}
        </Link>

        <header className="studio-cr-workspace__header">
          <div className="studio-cr-workspace__identity">
            <h1 className="studio-cr-workspace__title">{title}</h1>
            <p className="studio-cr-workspace__subtitle">
              {[creator || null, duration, updated ? t('lastUpdated', { date: updated }) : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <span
            className={`studio-dd-badge ${
              detail.review_status === 'pending_review'
                ? 'studio-dd-badge--draft'
                : detail.review_status === 'live'
                  ? 'studio-dd-badge--published'
                  : 'studio-dd-badge--empty'
            }`}
          >
            {t(reviewStatusLabelKey(detail.review_status))}
          </span>
        </header>

        <nav className="studio-cr-steps" aria-label={t('stepsAria')}>
          {CONTENT_REVIEW_STEPS.map((id) => (
            <button
              key={id}
              type="button"
              className={`studio-cr-steps__btn${step === id ? ' studio-cr-steps__btn--active' : ''}`}
              aria-current={step === id ? 'step' : undefined}
              onClick={() => requestStepChange(id)}
            >
              {t(CONTENT_REVIEW_STEP_LABEL_KEYS[id])}
            </button>
          ))}
        </nav>

        <div className="studio-cr-workspace__layout">
          {/* Media stays mounted across steps so playback is not reset. */}
          <ContentReviewMediaPreview media={detail.media} title={title} />
          <div className="studio-cr-workspace__content">
            {/* Keep editors mounted so unsaved work survives step changes. */}
            <div hidden={step !== 'details'}>
              <ContentReviewMetadataStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                concurrencyToken={concurrencyToken}
                onConcurrencyToken={setConcurrencyToken}
                onSaved={applyMetadataSaved}
                registerDirty={setDirtyDetails}
              />
            </div>
            <div hidden={step !== 'safety'}>
              <ContentReviewSafetyStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                initialAssignments={detail.safety.assignments}
                initialSafetyState={detail.safety.safety_review_state}
                initialReviewedAt={detail.safety.safety_reviewed_at}
                initialCatalogRevision={detail.safety.catalog_revision ?? null}
                permissions={detail.permissions}
                registerDirty={setDirtySafety}
                onSafetyUpdated={applySafetyUpdated}
              />
            </div>
            <div hidden={step !== 'practice'}>
              <ContentReviewPracticeFlowStep
                sessionId={detail.id}
                reviewStatus={detail.review_status}
                concurrencyToken={concurrencyToken}
                onConcurrencyToken={setConcurrencyToken}
                onSaved={applyPracticeFlowSaved}
                registerDirty={setDirtyPractice}
              />
            </div>
            {step !== 'details' && step !== 'safety' && step !== 'practice' ? stepContent : null}
            {step !== 'summary' ? (
              <div className="studio-cr-workspace__readiness-aside">
                <ContentReviewReadinessPanel
                  readiness={detail.readiness}
                  onNavigate={requestStepChange}
                  compact
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <StudioConfirmDialog
        open={leaveOpen}
        title={t('workspace.leaveDirtyTitle')}
        message={t('workspace.leaveDirtyBody')}
        cancelLabel={t('workspace.stay')}
        confirmLabel={t('workspace.leaveAnyway')}
        onCancel={() => {
          setLeaveOpen(false);
          setPendingStep(null);
          setPendingHref(null);
        }}
        onConfirm={() => {
          if (pendingStep) setStep(pendingStep);
          const href = pendingHref;
          setLeaveOpen(false);
          setPendingStep(null);
          setPendingHref(null);
          if (href) router.push(href);
        }}
      />
    </main>
  );
}
