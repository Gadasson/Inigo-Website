import ContentReviewShell from '@/components/studio/content-review/ContentReviewShell';
import SafetyLibraryCapabilityGate from '@/components/studio/content-review/SafetyLibraryCapabilityGate';

export default function SafetyProfilesLayout({ children }: { children: React.ReactNode }) {
  return (
    <ContentReviewShell>
      <SafetyLibraryCapabilityGate>{children}</SafetyLibraryCapabilityGate>
    </ContentReviewShell>
  );
}
