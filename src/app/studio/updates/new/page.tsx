import CreatorUpdateCapabilityGate from '@/components/studio/updates/CreatorUpdateCapabilityGate';
import CreatorUpdateEditor from '@/components/studio/updates/CreatorUpdateEditor';

export const dynamic = 'force-dynamic';

export default function NewCreatorUpdatePage() {
  return (
    <CreatorUpdateCapabilityGate>
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-workspace__container--update">
          <CreatorUpdateEditor mode="create" />
        </div>
      </main>
    </CreatorUpdateCapabilityGate>
  );
}
