import { Suspense } from 'react';
import SafetyProfileDetailView from '@/components/studio/content-review/SafetyProfileDetailView';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
};

export default async function SafetyProfileDetailPage({ params }: Props) {
  const { id } = await params;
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
      <SafetyProfileDetailView profileId={id} />
    </Suspense>
  );
}
