import { Suspense } from 'react';
import DailyDiscoveryDayPageClient from './DailyDiscoveryDayPageClient';

export const dynamic = 'force-dynamic';

export default function DailyDiscoveryDayPage() {
  return (
    <Suspense
      fallback={
        <main className="studio-workspace">
          <div className="studio-workspace__container">
            <p className="studio-session-list__status">…</p>
          </div>
        </main>
      }
    >
      <DailyDiscoveryDayPageClient />
    </Suspense>
  );
}
