'use client';

import LoadingRemoteImage from '@/components/LoadingRemoteImage';
import { useTranslations } from 'next-intl';
import type { ContentReviewMedia } from '@/lib/api/studioContentReview';

type Props = {
  media: ContentReviewMedia;
  title: string;
};

/**
 * Sticky media preview. Kept mounted across workspace steps so playback
 * is not reset when the reviewer changes sections.
 */
export default function ContentReviewMediaPreview({ media, title }: Props) {
  const t = useTranslations('contentReview');
  const cover = media.thumbnail_display_url || media.thumbnail_url;
  const audioUrl = media.audio_url?.trim() || null;
  const videoUrl = media.video_url?.trim() || null;
  const showVideo = media.has_video && Boolean(videoUrl);
  const showAudio = !showVideo && media.has_audio && Boolean(audioUrl);

  return (
    <aside className="studio-cr-media" aria-label={t('mediaPreviewAria')}>
      <div className="studio-cr-media__cover">
        {cover ? (
          <LoadingRemoteImage
            src={cover}
            alt=""
            width={640}
            height={360}
            className="studio-cr-media__cover-img"
          />
        ) : (
          <div className="studio-cr-media__cover-empty">{t('noCover')}</div>
        )}
      </div>
      <p className="studio-cr-media__title">{title}</p>
      {showVideo ? (
        <video
          className="studio-cr-media__player"
          src={videoUrl!}
          controls
          playsInline
          preload="metadata"
        />
      ) : null}
      {showAudio ? (
        <audio className="studio-cr-media__player" src={audioUrl!} controls preload="metadata" />
      ) : null}
      {!showVideo && !showAudio ? (
        <p className="studio-cr-media__empty">{t('noMedia')}</p>
      ) : null}
      {media.media_type ? (
        <p className="studio-cr-media__type">
          {media.media_type === 'video'
            ? t('mediaTypeVideo')
            : media.media_type === 'audio'
              ? t('mediaTypeAudio')
              : media.media_type}
        </p>
      ) : null}
    </aside>
  );
}
