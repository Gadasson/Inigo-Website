'use client';

import { useTranslations } from 'next-intl';
import { isValidHttpsUrl, type CreatorUpdateKind } from '@/lib/studio/creatorUpdate';
import type { CreatorUpdateVideo } from '@/lib/studio/creatorUpdateVideo';
import CreatorUpdateVideoPlayer from './CreatorUpdateVideoPlayer';

type Props = {
  publisherName: string;
  publisherPhotoUrl: string | null;
  kind: CreatorUpdateKind;
  title: string;
  body: string;
  imageSrc: string | null;
  externalUrl: string;
  video?: CreatorUpdateVideo | null;
  videoPosterFallback?: string | null;
  videoPending?: boolean;
};

export default function CreatorUpdatePreview({
  publisherName,
  publisherPhotoUrl,
  kind,
  title,
  body,
  imageSrc,
  externalUrl,
  video = null,
  videoPosterFallback = null,
  videoPending = false,
}: Props) {
  const t = useTranslations('updates');
  const showCta = isValidHttpsUrl(externalUrl);
  const kindLabel = kind === 'invitation' ? t('kindInvitation') : t('kindMessage');
  const titleText = title.trim() ? title : t('previewTitlePlaceholder');
  const bodyText = body.trim() ? body : t('previewBodyPlaceholder');
  const showVideo = !imageSrc && (video != null || videoPending);

  return (
    <aside className="studio-update-preview" aria-labelledby="studio-update-preview-heading">
      <h2 id="studio-update-preview-heading" className="studio-update-preview__heading">
        {t('previewHeading')}
      </h2>
      <article className="studio-update-preview__card">
        <div className="studio-update-preview__identity">
          {publisherPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="studio-update-preview__avatar"
              src={publisherPhotoUrl}
              alt=""
              width={36}
              height={36}
            />
          ) : (
            <span className="studio-update-preview__avatar studio-update-preview__avatar--empty" aria-hidden>
              {publisherName.trim().slice(0, 1) || '•'}
            </span>
          )}
          <div>
            <p className="studio-update-preview__name">{publisherName || t('previewPublisherFallback')}</p>
            <p className="studio-update-preview__kind">{kindLabel}</p>
          </div>
        </div>
        {imageSrc ? (
          <div className="studio-update-preview__image-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="studio-update-preview__image" src={imageSrc} alt="" />
          </div>
        ) : null}
        {showVideo ? (
          <CreatorUpdateVideoPlayer
            video={video}
            posterFallback={videoPosterFallback}
            pending={videoPending}
            className="studio-update-preview__video"
          />
        ) : null}
        <h3 className="studio-update-preview__title">{titleText}</h3>
        <p className="studio-update-preview__body">{bodyText}</p>
        {showCta ? (
          <span className="studio-update-preview__cta">{t('previewCta')}</span>
        ) : null}
      </article>
    </aside>
  );
}
