'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { shouldLoadGuidedSessionsWorkspace } from '@/lib/studio/studioAreas';

/**
 * Blocks every guided-session screen, including a direct URL, until the
 * parsed capability allows it. Children stay unmounted, so they do not fetch.
 */
export default function GuidedSessionCapabilityGate({ children }: { children: React.ReactNode }) {
  const { status, enabled, capabilities, guidedSessionOnBehalf } = useStudioAccess();
  const t = useTranslations('capability');

  if (status.state !== 'connected' || !enabled) return null;

  if (
    !shouldLoadGuidedSessionsWorkspace({
      enabled,
      capabilities,
      guidedSessionOnBehalf,
    })
  ) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container">
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('guidedSessionsTitle')}</p>
            <p className="studio-session-list__empty-text">{t('guidedSessionsBody')}</p>
            <Link href="/studio" className="studio-form-page__back">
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
