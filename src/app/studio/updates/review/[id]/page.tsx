import { Suspense } from 'react';
import CreatorUpdateReviewWorkspace from '@/components/studio/updates/CreatorUpdateReviewWorkspace';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
};

export default async function CreatorUpdateReviewDetailPage({ params }: Props) {
  const { id } = await params;
  const updateId = Number(id);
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
      {Number.isInteger(updateId) && updateId > 0 ? (
        <CreatorUpdateReviewWorkspace updateId={updateId} />
      ) : null}
    </Suspense>
  );
}
