'use client';

import LoadingRemoteImage from '@/components/LoadingRemoteImage';
import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import type { GuidedSessionEditorForm } from '@/lib/studio/guidedSessionEditorForm';
import {
  GUIDED_SESSION_DIFFICULTIES,
  GUIDED_SESSION_LANGUAGES,
} from '@/lib/studio/guidedSessionOptions';
import { guidedSessionDurationDisplayLabel } from '@/lib/studio/guidedSessionDuration';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import {
  getVideoOptimizationDisplayStatus,
  guidedSessionCanonicalVideoUrl,
  guidedSessionCoverPreviewUrl,
  guidedSessionMediaUrl,
  hasGuidedSessionAudio,
  hasGuidedSessionCover,
  hasGuidedSessionPrimaryMedia,
  hasGuidedSessionPrimaryMediaConflict,
  hasGuidedSessionVideo,
} from '@/lib/studio/guidedSessionMedia';
import { useTranslations } from 'next-intl';

type Props = {
  session: StudioGuidedSession;
  form: GuidedSessionEditorForm;
};

const LANGUAGE_LABEL_KEYS: Record<string, string> = {
  en: 'languageEn',
  he: 'languageHe',
};

const DIFFICULTY_LABEL_KEYS: Record<string, string> = {
  beginner: 'difficultyBeginner',
  intermediate: 'difficultyIntermediate',
  advanced: 'difficultyAdvanced',
};

function optionLabel(
  options: readonly { value: string; label: string }[],
  labelKeys: Record<string, string>,
  value: string,
  t: (key: string) => string,
): string {
  const key = labelKeys[value];
  return key ? t(key) : options.find((opt) => opt.value === value)?.label ?? value;
}

export default function GuidedSessionPreviewSection({ session, form }: Props) {
  const t = useTranslations('preview');
  const tm = useTranslations('media');
  const to = useTranslations('options');
  const ts = useTranslations('status');

  const coverUrl = guidedSessionCoverPreviewUrl(session);
  const audioUrl = guidedSessionMediaUrl(session, 'audio');
  /** Canonical optimized URL only — never the temporary `.source.` upload. */
  const videoUrl = guidedSessionCanonicalVideoUrl(session);
  const videoOptStatus = getVideoOptimizationDisplayStatus(session);
  const title = form.title.trim() || t('untitled');
  const description = form.description.trim() || t('descriptionPlaceholder');

  const phase = studioSessionPhase(session);
  const statusLabel =
    phase === 'draft'
      ? ts('draft')
      : phase === 'awaiting_approval'
        ? ts('awaitingApproval')
        : phase === 'live'
          ? ts('live')
          : phase === 'offline'
            ? ts('offline')
            : phase === 'archived'
              ? ts('archived')
              : session.status;

  const metaParts = [
    guidedSessionDurationDisplayLabel(session, form),
    optionLabel(GUIDED_SESSION_DIFFICULTIES, DIFFICULTY_LABEL_KEYS, form.difficulty, to),
    optionLabel(GUIDED_SESSION_LANGUAGES, LANGUAGE_LABEL_KEYS, form.language, to),
    form.instructor.trim() || null,
  ].filter(Boolean);

  const mediaStateLabel = (() => {
    const hasAudio = hasGuidedSessionAudio(session);
    const hasVideo = hasGuidedSessionVideo(session);
    if (hasAudio && hasVideo) return t('mediaConflict');
    if (hasAudio) return t('mediaAudio');
    if (videoOptStatus === 'optimizing') return t('mediaVideoOptimizing');
    if (videoOptStatus === 'failed') return t('mediaVideoFailed');
    if (hasVideo) return t('mediaVideo');
    return t('mediaNone');
  })();

  return (
    <section className="creator-workspace__section" aria-labelledby="workspace-preview-heading">
      <h2 id="workspace-preview-heading" className="creator-workspace__section-title">
        {t('title')}
      </h2>
      <p className="creator-workspace__section-lede">{t('lede')}</p>

      <article className="guided-session-preview" aria-label={t('cardAria')}>
        <div className="guided-session-preview__cover">
          {coverUrl ? (
            <LoadingRemoteImage
              src={coverUrl}
              className="guided-session-preview__cover-img"
            />
          ) : (
            <div className="guided-session-preview__cover-placeholder" aria-hidden>
              <span>Inigo</span>
            </div>
          )}
        </div>

        <div className="guided-session-preview__body">
          <div className="guided-session-preview__heading-row">
            <h3 className="guided-session-preview__title">{title}</h3>
            <span
              className={`guided-session-preview__status guided-session-preview__status--${session.status}`}
            >
              {statusLabel}
            </span>
          </div>
          <p className="guided-session-preview__description">{description}</p>

          <p className="guided-session-preview__meta">{metaParts.join(' · ')}</p>

          <p className="guided-session-preview__media-state">{mediaStateLabel}</p>

          {audioUrl ? (
            <audio
              className="guided-session-preview__audio"
              controls
              preload="metadata"
              src={audioUrl}
            >
              {tm('audioUnsupported')}
            </audio>
          ) : null}

          {videoUrl ? (
            <video
              className="guided-session-preview__video"
              controls
              preload="metadata"
              playsInline
              src={videoUrl}
            >
              {t('videoUnsupported')}
            </video>
          ) : null}
        </div>
      </article>

      {!hasGuidedSessionPrimaryMedia(session) &&
      !hasGuidedSessionPrimaryMediaConflict(session) &&
      videoOptStatus !== 'optimizing' &&
      videoOptStatus !== 'failed' ? (
        <p className="guided-session-preview__note">{t('notePrimary')}</p>
      ) : null}

      {hasGuidedSessionPrimaryMediaConflict(session) ? (
        <p className="guided-session-preview__note">{t('notePrimaryConflict')}</p>
      ) : null}

      {videoOptStatus === 'optimizing' ? (
        <p className="guided-session-preview__note">{t('noteVideoOptimizing')}</p>
      ) : null}

      {videoOptStatus === 'failed' ? (
        <p className="guided-session-preview__note">{t('noteVideoFailed')}</p>
      ) : null}

      {!hasGuidedSessionCover(session) ? (
        <p className="guided-session-preview__note">{t('noteCover')}</p>
      ) : null}
    </section>
  );
}
