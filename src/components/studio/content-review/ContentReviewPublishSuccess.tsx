'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { ContentReviewSessionDetail } from '@/lib/api/studioContentReview';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { publicationContractFromDetail } from '@/lib/studio/contentReviewPublication';
import { publicationReviewerLabel } from '@/lib/studio/contentReviewLifecycle';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

type Props = {
  detail: ContentReviewSessionDetail;
  queueHref: string;
};

export default function ContentReviewPublishSuccess({ detail, queueHref }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const contract = publicationContractFromDetail(detail);

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page">
        <section className="studio-cr-step studio-cr-success" aria-live="polite">
          <h1 className="studio-cr-step__title">{t('publication.successTitle')}</h1>
          <p className="studio-cr-step__lede">{t('publication.successBody')}</p>
          <dl className="studio-cr-meta">
            <div className="studio-cr-meta__row">
              <dt>{t('fields.publishedAt')}</dt>
              <dd>
                {formatSessionDate(detail.publication.published_at ?? undefined, locale) ||
                  t('noneListed')}
              </dd>
            </div>
            {contract.approval?.confirmed_at ? (
              <div className="studio-cr-meta__row">
                <dt>{t('publication.approvalConfirmedAt')}</dt>
                <dd>{formatSessionDate(contract.approval.confirmed_at, locale)}</dd>
              </div>
            ) : null}
            {contract.approval ? (
              <div className="studio-cr-meta__row">
                <dt>{t('publication.approvalReviewer')}</dt>
                <dd>
                  {t('publication.approvedBy', {
                    name:
                      publicationReviewerLabel(contract.approval, t('actors.teamFallback')) ??
                      t('actors.teamFallback'),
                  })}
                </dd>
              </div>
            ) : null}
          </dl>
          <div className="studio-cr-success__actions">
            <Link href={queueHref} className="studio-form__submit">
              {t('publication.backToReview')}
            </Link>
            <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__secondary">
              {t('publication.backToManagement')}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
