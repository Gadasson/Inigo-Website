import CreatorUpdateReviewCapabilityGate from '@/components/studio/updates/CreatorUpdateReviewCapabilityGate';

export default function CreatorUpdateReviewLayout({ children }: { children: React.ReactNode }) {
  return <CreatorUpdateReviewCapabilityGate>{children}</CreatorUpdateReviewCapabilityGate>;
}
