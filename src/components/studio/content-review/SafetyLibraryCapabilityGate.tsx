'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { hasSafetyLibraryStudioAccess } from '@/lib/api/studioBootstrap';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

export default function SafetyLibraryCapabilityGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status, enabled, contentReview } = useStudioAccess();
  const t = useTranslations('contentReview');

  if (status.state !== 'connected' || !enabled) return null;

  if (!hasSafetyLibraryStudioAccess({ enabled, contentReview })) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('safety.libraryUnavailableTitle')}</p>
            <p className="studio-session-list__empty-text">{t('safety.libraryUnavailableBody')}</p>
            <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__back">
              ← {t('backToStudio')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return children;
}
