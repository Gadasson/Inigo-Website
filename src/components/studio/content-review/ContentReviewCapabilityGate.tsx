'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { hasContentReviewStudioAccess } from '@/lib/api/studioBootstrap';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

/**
 * Blocks Content Review screens until review or publish is granted.
 * Children stay unmounted so they do not fetch.
 */
export default function ContentReviewCapabilityGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status, enabled, contentReview } = useStudioAccess();
  const t = useTranslations('contentReview');

  if (status.state !== 'connected' || !enabled) return null;

  if (!hasContentReviewStudioAccess({ enabled, contentReview })) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('unavailableTitle')}</p>
            <p className="studio-session-list__empty-text">{t('unavailableBody')}</p>
            <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__back">
              <span className="studio-back-arrow" aria-hidden>
                ←
              </span>{' '}
              {t('backToStudio')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return children;
}
