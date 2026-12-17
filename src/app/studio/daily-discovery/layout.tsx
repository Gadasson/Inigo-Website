import DailyDiscoveryCapabilityGate from '@/components/studio/daily-discovery/DailyDiscoveryCapabilityGate';

export default function DailyDiscoveryLayout({ children }: { children: React.ReactNode }) {
  return <DailyDiscoveryCapabilityGate>{children}</DailyDiscoveryCapabilityGate>;
}
