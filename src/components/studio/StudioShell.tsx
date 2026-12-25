'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import CreatorHome from './CreatorHome';

export default function StudioShell() {
  const t = useTranslations();

  return (
    <Suspense
      fallback={
        <main className="studio-workspace">
          <div className="studio-workspace__container">
            <p className="studio-session-list__status" role="status">
              {t('gate.loading')}
            </p>
          </div>
        </main>
      }
    >
      <CreatorHome />
    </Suspense>
  );
}
