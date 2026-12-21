import { Suspense } from 'react';
import ContentReviewQueue from '@/components/studio/content-review/ContentReviewQueue';

export const dynamic = 'force-dynamic';

export default function ContentReviewPage() {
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
      <ContentReviewQueue />
    </Suspense>
  );
}
