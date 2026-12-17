import { Suspense } from 'react';
import DailyDiscoverySpecialDetailPageClient from './DailyDiscoverySpecialDetailPageClient';

export const dynamic = 'force-dynamic';

export default function DailyDiscoverySpecialDetailPage() {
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
      <DailyDiscoverySpecialDetailPageClient />
    </Suspense>
  );
}
