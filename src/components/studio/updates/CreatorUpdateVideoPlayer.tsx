'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CreatorUpdateVideo } from '@/lib/studio/creatorUpdateVideo';

type Props = {
  video: CreatorUpdateVideo | null;
  /** Local frame while uploading or processing, before a server poster exists. */
  posterFallback?: string | null;
  /** A local video that is not attached yet. */
  pending?: boolean;
  className?: string;
};

/**
 * Poster first. The video element mounts only after an explicit play request,
 * and unmounts when the source changes.
 */
export default function CreatorUpdateVideoPlayer({ video, posterFallback = null, pending = false, className }: Props) {
  const t = useTranslations('updates');
  const [playing, setPlaying] = useState(false);
  const playbackUrl = video?.status === 'ready' ? video.playbackUrl : null;
  const poster = video?.posterUrl ?? posterFallback;

  useEffect(() => {
    setPlaying(false);
  }, [playbackUrl]);

  const frameClass = `studio-update-video${className ? ` ${className}` : ''}`;

  if (playing && playbackUrl) {
    return (
      <div className={frameClass}>
        <video
          className="studio-update-video__media"
          src={playbackUrl}
          poster={poster ?? undefined}
          controls
          autoPlay
          playsInline
          preload="metadata"
        />
      </div>
    );
  }

  const status = pending
    ? t('videoPreviewUploading')
    : video?.status === 'failed'
      ? t('videoPreviewFailed')
      : video?.status === 'processing'
        ? t('videoPreviewProcessing')
        : null;

  return (
    <div className={frameClass}>
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="studio-update-video__media" src={poster} alt="" />
      ) : (
        <span className="studio-update-video__placeholder" aria-hidden />
      )}
      {playbackUrl ? (
        <button
          type="button"
          className="studio-update-video__play"
          onClick={() => setPlaying(true)}
          aria-label={t('videoPlay')}
        >
          <span aria-hidden>▶</span>
        </button>
      ) : null}
      {status ? <span className="studio-update-video__status">{status}</span> : null}
    </div>
  );
}
