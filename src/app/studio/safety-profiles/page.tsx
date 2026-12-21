import { Suspense } from 'react';
import SafetyProfilesLibrary from '@/components/studio/content-review/SafetyProfilesLibrary';

export const dynamic = 'force-dynamic';

export default function SafetyProfilesPage() {
  return (
    <Suspense
      fallback={
        <main className="studio-workspace">
          <div className="studio-workspace__container studio-dd-page">
            <p className="studio-session-list__status">…</p>
          </div>
        </main>
      }
    >
      <SafetyProfilesLibrary />
    </Suspense>
  );
}
