'use client';

import DailyDiscoveryBoard from '@/components/studio/daily-discovery/DailyDiscoveryBoard';

export default function DailyDiscoveryPage() {
  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page">
        <DailyDiscoveryBoard />
      </div>
    </main>
  );
}
