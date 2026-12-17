import DailyDiscoveryCapabilityGate from '@/components/studio/daily-discovery/DailyDiscoveryCapabilityGate';
import DailyDiscoveryShell from '@/components/studio/daily-discovery/DailyDiscoveryShell';

export default function DailyDiscoveryLayout({ children }: { children: React.ReactNode }) {
  return (
    <DailyDiscoveryShell>
      <DailyDiscoveryCapabilityGate>{children}</DailyDiscoveryCapabilityGate>
    </DailyDiscoveryShell>
  );
}
