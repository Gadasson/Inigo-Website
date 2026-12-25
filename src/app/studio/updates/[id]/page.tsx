'use client';

import { use } from 'react';
import CreatorUpdateCapabilityGate from '@/components/studio/updates/CreatorUpdateCapabilityGate';
import CreatorUpdateEditor from '@/components/studio/updates/CreatorUpdateEditor';

export default function CreatorUpdateEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const updateId = Number(id);
  return (
    <CreatorUpdateCapabilityGate>
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-workspace__container--update">
          {Number.isInteger(updateId) && updateId > 0 ? (
            <CreatorUpdateEditor mode="edit" updateId={updateId} />
          ) : null}
        </div>
      </main>
    </CreatorUpdateCapabilityGate>
  );
}
