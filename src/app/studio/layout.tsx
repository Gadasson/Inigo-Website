import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { AuthProvider } from '@/contexts/AuthContext';
import { StudioAccessProvider } from '@/contexts/StudioAccessContext';
import { StudioIntlProvider, StudioLocaleSync } from '@/contexts/StudioIntlContext';
import StudioGate from '@/components/studio/StudioGate';
import { STUDIO_LOCALE_COOKIE, resolveStudioSsrLocale } from '@/lib/studio/studioLocale';
import { STUDIO_NAV_COLLAPSED_BOOTSTRAP } from '@/lib/studio/studioNavPreference';
import './studio.css';

export const metadata: Metadata = {
  title: 'Studio — Inigo',
  description: 'Inigo Studio',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const initialLocale = resolveStudioSsrLocale(cookieStore.get(STUDIO_LOCALE_COOKIE)?.value);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STUDIO_NAV_COLLAPSED_BOOTSTRAP }} />
      <StudioIntlProvider initialLocale={initialLocale}>
        <AuthProvider>
          <StudioAccessProvider>
            <Suspense
              fallback={
                <div className="studio-loading" role="status" aria-live="polite">
                  <span className="studio-loading__text">…</span>
                </div>
              }
            >
              <StudioLocaleSync />
              <StudioGate>{children}</StudioGate>
            </Suspense>
          </StudioAccessProvider>
        </AuthProvider>
      </StudioIntlProvider>
    </>
  );
}
