import { Suspense } from 'react';
import CreatorUpdateReviewQueue from '@/components/studio/updates/CreatorUpdateReviewQueue';

export const dynamic = 'force-dynamic';

export default function CreatorUpdateReviewPage() {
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
      <CreatorUpdateReviewQueue />
    </Suspense>
  );
}
