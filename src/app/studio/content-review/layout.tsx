import ContentReviewCapabilityGate from '@/components/studio/content-review/ContentReviewCapabilityGate';
import ContentReviewShell from '@/components/studio/content-review/ContentReviewShell';

export default function ContentReviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <ContentReviewShell>
      <ContentReviewCapabilityGate>{children}</ContentReviewCapabilityGate>
    </ContentReviewShell>
  );
}
