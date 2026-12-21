'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import StudioLanguageToggle from '@/components/studio/StudioLanguageToggle';
import StudioBackendStatus from '@/components/studio/StudioBackendStatus';
import { CONTENT_MANAGEMENT_HREF } from '@/lib/studio/studioAreas';

/**
 * Standalone Daily Discovery pages sit outside StudioShell, so they do not
 * inherit --studio-container / --studio-gutter. This shell defines the same
 * tokens locally and keeps a compact studio chrome.
 */
export default function DailyDiscoveryShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const { user, signOut } = useAuth();

  return (
    <div className="studio-dd-shell">
      <header className="studio-dd-shell__header">
        <div className="studio-dd-shell__header-inner">
          <Link href={CONTENT_MANAGEMENT_HREF} className="studio-dd-shell__brand">
            <Image
              src="/images/heart_logo_last.svg"
              alt="Inigo logo"
              width={28}
              height={28}
              priority
            />
            <span className="studio-dd-shell__brand-name">Inigo</span>
            <span className="studio-dd-shell__product">{t('shell.product')}</span>
          </Link>
          <div className="studio-dd-shell__lang">
            <StudioLanguageToggle />
          </div>
          <div className="studio-dd-shell__user">
            {user?.email ? <span className="studio-dd-shell__email">{user.email}</span> : null}
            <button type="button" className="studio-dd-shell__logout" onClick={() => signOut()}>
              {t('shell.logOut')}
            </button>
          </div>
        </div>
      </header>
      <div className="studio-dd-shell__body">{children}</div>
      <footer className="studio-dd-shell__footer">
        <div className="studio-dd-shell__header-inner">
          <StudioBackendStatus />
        </div>
      </footer>
    </div>
  );
}
