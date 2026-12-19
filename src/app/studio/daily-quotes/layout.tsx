import DailyQuotesCapabilityGate from '@/components/studio/daily-quotes/DailyQuotesCapabilityGate';
import DailyQuotesShell from '@/components/studio/daily-quotes/DailyQuotesShell';

export default function DailyQuotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <DailyQuotesShell>
      <DailyQuotesCapabilityGate>{children}</DailyQuotesCapabilityGate>
    </DailyQuotesShell>
  );
}
