'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { hasCreatorUpdatesReviewStudioAccess } from '@/lib/api/studioBootstrap';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

/** Blocks Creator Updates review screens until review or publish is granted. */
export default function CreatorUpdateReviewCapabilityGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status, enabled, creatorUpdates } = useStudioAccess();
  const t = useTranslations('updatesReview');

  if (status.state !== 'connected' || !enabled) return null;

  if (!hasCreatorUpdatesReviewStudioAccess({ enabled, creatorUpdates })) {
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
