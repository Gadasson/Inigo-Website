'use client';

import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import type { GuidedSessionEditorForm } from '@/lib/studio/guidedSessionEditorForm';
import type { CreatorWorkspaceSection } from '@/lib/studio/creatorWorkspaceSections';
import type { WorkspaceReadiness } from '@/lib/studio/workspaceReadiness';
import type { OnGuidedSessionMediaUpdated } from '@/lib/studio/guidedSessionMediaTypes';
import type { GuidedSessionMediaActivity } from '@/lib/studio/guidedSessionMedia';
import GuidedSessionMediaSection from '@/components/studio/guided-session/GuidedSessionMediaSection';
import GuidedSessionPreviewSection from '@/components/studio/guided-session/GuidedSessionPreviewSection';
import GuidedSessionShareSection from '@/components/studio/guided-session/GuidedSessionShareSection';

type Props = {
  activeSection: CreatorWorkspaceSection;
  session: StudioGuidedSession;
  form: GuidedSessionEditorForm;
  sessionId: number;
  status: string;
  readiness: WorkspaceReadiness;
  isEditable: boolean;
  canReplaceLiveMedia?: boolean;
  canReplaceLiveCover?: boolean;
  onSessionUpdated: OnGuidedSessionMediaUpdated;
  onSessionPublished: (session: StudioGuidedSession) => void;
  onSessionResubmitted?: (session: StudioGuidedSession) => void;
  onMediaActivityChange?: (activity: GuidedSessionMediaActivity) => void;
  mediaBusy?: boolean;
  submitForApproval?: boolean;
  directUploadEnabled?: boolean;
  allowOffsetEdit?: boolean;
  onOffsetChange?: (mediaKind: 'audio' | 'video', seconds: number | null) => void;
  onPendingSelectionChange?: (slotId: string, pending: boolean) => void;
  onSlotDeferredSelectionChange?: (slotId: string, pending: boolean) => void;
  onSubmitDeferredSelection?: (slotId: string, submit: (() => Promise<boolean>) | null) => void;
  onRequestReview?: () => void;
  onNavigateMedia?: () => void;
  cancelSelectionVersion?: number;
};

/**
 * Client-only workspace tabs (media, preview, share).
 * Media stays mounted while the lazy chunk is open so in-flight upload /
 * attach-pending state survives Preview ↔ Publish navigation.
 */
export default function GuidedSessionWorkspaceTabs({
  activeSection,
  session,
  form,
  sessionId,
  status,
  readiness,
  isEditable,
  canReplaceLiveMedia = false,
  canReplaceLiveCover = false,
  onSessionUpdated,
  onSessionPublished,
  onSessionResubmitted,
  onMediaActivityChange,
  mediaBusy = false,
  submitForApproval = false,
  directUploadEnabled = false,
  allowOffsetEdit = false,
  onOffsetChange,
  onPendingSelectionChange,
  onSlotDeferredSelectionChange,
  onSubmitDeferredSelection,
  onRequestReview,
  onNavigateMedia,
  cancelSelectionVersion = 0,
}: Props) {
  const showMediaPane = activeSection === 'media';

  return (
    <>
      <div hidden={!showMediaPane}>
        <GuidedSessionMediaSection
          session={session}
          isEditable={isEditable}
          canReplaceLiveMedia={canReplaceLiveMedia}
          canReplaceLiveCover={canReplaceLiveCover}
          directUploadEnabled={directUploadEnabled}
          onSessionUpdated={onSessionUpdated}
          onMediaActivityChange={onMediaActivityChange}
          allowOffsetEdit={allowOffsetEdit}
          onOffsetChange={onOffsetChange}
          onPendingSelectionChange={onPendingSelectionChange}
          onSlotDeferredSelectionChange={onSlotDeferredSelectionChange}
          onSubmitDeferredSelection={onSubmitDeferredSelection}
          onRequestReview={onRequestReview}
          cancelSelectionVersion={cancelSelectionVersion}
        />
      </div>

      {activeSection === 'preview' ? (
        <GuidedSessionPreviewSection session={session} form={form} />
      ) : null}

      {activeSection === 'share' ? (
        <GuidedSessionShareSection
          session={session}
          sessionId={sessionId}
          sessionSlug={session.session_id}
          status={status}
          isAvailable={session.is_available ?? false}
          readiness={readiness}
          mediaBusy={mediaBusy}
          submitForApproval={submitForApproval}
          onSessionPublished={onSessionPublished}
          onSessionResubmitted={onSessionResubmitted ?? onSessionPublished}
          onNavigateMedia={onNavigateMedia}
          directUploadEnabled={directUploadEnabled}
        />
      ) : null}
    </>
  );
}
