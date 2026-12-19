import { Suspense } from 'react';
import DailyQuotesBoard from '@/components/studio/daily-quotes/DailyQuotesBoard';

export const dynamic = 'force-dynamic';

export default function DailyQuotesPage() {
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
      <DailyQuotesBoard />
    </Suspense>
  );
}
