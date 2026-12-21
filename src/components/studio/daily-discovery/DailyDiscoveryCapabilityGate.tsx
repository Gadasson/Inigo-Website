'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { hasDailyDiscoveryStudioAccess } from '@/lib/api/studioBootstrap';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

/**
 * Blocks Daily Discovery screens until edit or publish is granted.
 * Children stay unmounted so they do not fetch.
 */
export default function DailyDiscoveryCapabilityGate({ children }: { children: React.ReactNode }) {
  const { status, enabled, dailyDiscovery } = useStudioAccess();
  const t = useTranslations('dailyDiscovery');

  if (status.state !== 'connected' || !enabled) return null;

  if (!hasDailyDiscoveryStudioAccess({ enabled, dailyDiscovery })) {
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
