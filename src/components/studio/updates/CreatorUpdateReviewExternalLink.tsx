'use client';

import { useTranslations } from 'next-intl';
import {
  creatorUpdateExternalHostname,
  isValidHttpsUrl,
} from '@/lib/studio/creatorUpdate';

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M10 7H7.5A2.5 2.5 0 0 0 5 9.5v7A2.5 2.5 0 0 0 7.5 19h7A2.5 2.5 0 0 0 17 16.5V14"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M13 5h6v6M19 5l-8 8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function CreatorUpdateReviewExternalLink({
  url,
  changed = false,
  heading,
}: {
  url: string | null | undefined;
  changed?: boolean;
  heading?: string;
}) {
  const t = useTranslations('updatesReview');
  if (!url || !isValidHttpsUrl(url)) return null;
  const hostname = creatorUpdateExternalHostname(url);
  if (!hostname) return null;

  return (
    <section
      className={`studio-update-review-link${changed ? ' studio-update-review__field--changed' : ''}`}
      aria-label={heading ?? t('externalLinkHeading')}
    >
      <div className="studio-update-review-link__head">
        <span className="studio-update-review-link__icon" aria-hidden>
          <ExternalLinkIcon />
        </span>
        <h3 className="studio-update-review-link__title">{heading ?? t('externalLinkHeading')}</h3>
      </div>
      <p className="studio-update-review-link__host" dir="ltr">
        {hostname}
      </p>
      <p className="studio-update-review-link__url" dir="ltr">
        {url}
      </p>
      <a
        className="studio-update-review-link__button"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span className="studio-update-review-link__icon" aria-hidden>
          <ExternalLinkIcon />
        </span>
        {t('openLinkForReview')}
      </a>
    </section>
  );
}
