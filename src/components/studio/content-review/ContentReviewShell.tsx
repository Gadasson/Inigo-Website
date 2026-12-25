/**
 * Content Review uses the shared Studio workspace layout from StudioGate.
 * This wrapper remains so existing route layouts keep a stable import.
 */
export default function ContentReviewShell({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
