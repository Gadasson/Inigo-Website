import DailyDiscoveryLibraryEditor from '@/components/studio/daily-discovery/DailyDiscoveryLibraryEditor';

export default async function DiscoveryLibraryEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DailyDiscoveryLibraryEditor key={id} id={id} />;
}
