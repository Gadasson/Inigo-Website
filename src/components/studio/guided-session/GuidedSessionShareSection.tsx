'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  getGuidedSession,
  publishGuidedSession,
  resubmitGuidedSession,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { formatPublishAvailableAt } from '@/lib/studio/formatPublishAvailableAt';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import {
  parsePublishControlError,
  type PublishControlError,
} from '@/lib/studio/parsePublishControlError';
import type { WorkspaceReadiness } from '@/lib/studio/workspaceReadiness';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import WorkspaceReadinessChecklist from '@/components/studio/workspace/WorkspaceReadinessChecklist';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
  creatorCanOpenResubmit,
  creatorSessionEditorialStatus,
  creatorSessionIsRejected,
} from '@/lib/studio/creatorEditorial';
import {
  buildResubmitBody,
  lifecycleErrorMessageKey,
  shouldReconcileUncertainEditorialMutation,
} from '@/lib/studio/contentReviewLifecycle';

type Props = {
  session: StudioGuidedSession;
  sessionId: number;
  sessionSlug: string;
  status: string;
  isAvailable: boolean;
  readiness: WorkspaceReadiness;
  mediaBusy?: boolean;
  submitForApproval?: boolean;
  onSessionPublished: (session: StudioGuidedSession) => void;
  onSessionResubmitted?: (session: StudioGuidedSession) => void;
  onNavigateMedia?: () => void;
  directUploadEnabled?: boolean;
};

function publicSessionPath(slug: string): string {
  return `/guided-session/${slug}`;
}

export default function GuidedSessionShareSection({
  session,
  sessionId,
  sessionSlug,
  status,
  isAvailable,
  readiness,
  mediaBusy = false,
  submitForApproval = false,
  onSessionPublished,
  onSessionResubmitted,
  onNavigateMedia,
  directUploadEnabled = false,
}: Props) {
  const { getIdToken } = useAuth();
  const t = useTranslations('publish');
  const tReview = useTranslations('contentReview');
  const locale = useLocale();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishControlError, setPublishControlError] = useState<PublishControlError | null>(null);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creatorMessage, setCreatorMessage] = useState('');
  const [resubmitSuccess, setResubmitSuccess] = useState(false);

  const editorialStatus = creatorSessionEditorialStatus(session);
  const isRejected = creatorSessionIsRejected(session);
  const canResubmit = creatorCanOpenResubmit(session);
  const isDraft = status === 'draft' && !canResubmit && !isRejected;
  const isSubmitted =
    (status === 'available' && !isAvailable && !canResubmit && !isRejected) ||
    editorialStatus === 'pending_review' ||
    editorialStatus === 'in_review' ||
    editorialStatus === 'resubmitted';
  const isLive = status === 'available' && isAvailable;
  const isPreviouslyPublishedOffline = studioSessionPhase(session) === 'offline';
  const { publishable } = readiness;
  const pendingWork = mediaBusy || !publishable;
  const replacement = session.media_replacement ?? null;
  const replacementRoleKey = replacement ? `mediaReview.roles.${replacement.media_type}` : '';
  const legacyReplacement = !directUploadEnabled && replacement?.status === 'ready_for_review';
  const replacementStatusKey = replacement ? `mediaReview.status.${replacement.status}` : '';
  const replacementCard = replacement ? (
    <div className="studio-cr-panel studio-cr-media-publish-status">
      <h3>{tReview('mediaReview.replacementStatusTitle')}</h3>
      <p><strong>{tReview.has(replacementRoleKey) ? tReview(replacementRoleKey as never) : replacement.media_type}</strong> · {legacyReplacement ? tReview('mediaReview.legacySubmitted') : tReview.has(replacementStatusKey) ? tReview(replacementStatusKey as never) : replacement.status}</p>
      {legacyReplacement ? <p>{tReview('mediaReview.legacyApprovalUnavailable')}</p> : null}
      {replacement.created_at ? <p>{tReview('mediaReview.submittedAt')}: {formatPublishAvailableAt(new Date(replacement.created_at), locale)}</p> : null}
      {replacement.rejection_reason ? <p className="studio-cr-media-review__feedback">{tReview('mediaReview.feedback')} {replacement.rejection_reason}</p> : null}
      {isPreviouslyPublishedOffline ? <p>{tReview('mediaReview.staysOffline')}</p> : null}
      <button type="button" className="creator-workspace__published-btn" onClick={onNavigateMedia}>{tReview('mediaReview.openMedia')}</button>
    </div>
  ) : null;

  const slug = publishedSlug ?? sessionSlug;
  const publicPath = slug ? publicSessionPath(slug) : null;

  const publicUrl = useMemo(() => {
    if (!publicPath) return null;
    if (typeof window === 'undefined') return publicPath;
    return `${window.location.origin}${publicPath}`;
  }, [publicPath]);

  const onPublishClick = () => {
    setPublishError(null);
    setPublishControlError(null);
    setConfirmOpen(true);
  };

  const onCancelConfirm = () => {
    if (publishing) return;
    setConfirmOpen(false);
  };

  const onConfirmPublish = async () => {
    setPublishing(true);
    setPublishError(null);
    setPublishControlError(null);

    try {
      const token = await getIdToken();
      const updated = await publishGuidedSession(sessionId, token);
      setPublishedSlug(updated.session_id ?? sessionSlug);
      onSessionPublished(updated);
      setConfirmOpen(false);
    } catch (err) {
      const controlError = parsePublishControlError(err);
      if (controlError) {
        setPublishControlError(controlError);
      } else if (err instanceof StudioApiError && (err.status === 403 || err.status === 404)) {
        setPublishError(t('noAccess'));
      } else {
        setPublishError(parseStudioApiError(err));
      }
      setConfirmOpen(false);
    } finally {
      setPublishing(false);
    }
  };

  const onConfirmResubmit = async () => {
    const expected = session.updated_at;
    if (!expected || pendingWork) return;
    setPublishing(true);
    setPublishError(null);
    setPublishControlError(null);
    try {
      const token = await getIdToken();
      const updated = await resubmitGuidedSession(
        sessionId,
        buildResubmitBody(expected, creatorMessage),
        token,
      );
      onSessionResubmitted?.(updated);
      setResubmitSuccess(true);
      setConfirmOpen(false);
      setCreatorMessage('');
    } catch (err) {
      const controlError = parsePublishControlError(err);
      if (controlError) {
        setPublishControlError(controlError);
        setConfirmOpen(false);
      } else if (shouldReconcileUncertainEditorialMutation(err)) {
        try {
          const token = await getIdToken();
          const refreshed = await getGuidedSession(sessionId, token);
          if (creatorSessionEditorialStatus(refreshed) === 'resubmitted') {
            onSessionResubmitted?.(refreshed);
            setResubmitSuccess(true);
            setConfirmOpen(false);
            return;
          }
        } catch {
          // Keep the original error if refresh fails.
        }
        setPublishError(tReview('lifecycle.errors.unknown'));
        setConfirmOpen(false);
      } else if (err instanceof StudioApiError && err.body && typeof err.body === 'object') {
        const code = 'code' in err.body ? String((err.body as { code?: string }).code ?? '') : '';
        setPublishError(
          code ? tReview(lifecycleErrorMessageKey(code) as never) : parseStudioApiError(err),
        );
        setConfirmOpen(false);
      } else {
        setPublishError(parseStudioApiError(err));
        setConfirmOpen(false);
      }
    } finally {
      setPublishing(false);
    }
  };

  const onCopyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (isLive) {
    return (
      <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
        <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
          {t('publishedTitle')}
        </h2>

        <div className="creator-workspace__published" role="status">
          <p className="creator-workspace__published-title">{t('publishedHeading')}</p>
          <p className="creator-workspace__published-text">{t('publishedText')}</p>
          {replacementCard}

          {publicPath ? (
            <div className="creator-workspace__published-actions">
              <a
                className="studio-form__submit creator-workspace__published-link"
                href={publicPath}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('viewPublicPage')}
              </a>
              {publicUrl ? (
                <button
                  type="button"
                  className="creator-workspace__published-btn"
                  onClick={() => void onCopyLink()}
                >
                  {copied ? t('linkCopied') : t('copyLink')}
                </button>
              ) : null}
              <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
                {t('backToSessions')}
              </Link>
            </div>
          ) : (
            <div className="creator-workspace__published-actions">
              <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
                {t('backToSessions')}
              </Link>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (isPreviouslyPublishedOffline) {
    return (
      <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
        <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
          {t('offlineTitle')}
        </h2>
        <div className="creator-workspace__published creator-workspace__published--offline" role="status">
          <p className="creator-workspace__published-text">{t('offlineBody')}</p>
          {replacementCard}
          <div className="creator-workspace__published-actions">
            <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
              {t('backToSessions')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (isRejected) {
    return (
      <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
        <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
          {tReview('creator.rejectedTitle')}
        </h2>
        <div className="creator-workspace__published studio-cr-creator-banner--rejected" role="status">
          {session.editorial?.feedback ? (
            <p className="creator-workspace__published-text">{session.editorial.feedback}</p>
          ) : (
            <p className="creator-workspace__published-text">{tReview('creator.rejectedBody')}</p>
          )}
          <div className="creator-workspace__published-actions">
            <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
              {t('backToSessions')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (canResubmit || resubmitSuccess) {
    return (
      <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
        <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
          {tReview('creator.resubmitTitle')}
        </h2>
        {resubmitSuccess ? (
          <div className="creator-workspace__published" role="status">
            <p className="creator-workspace__published-title">{tReview('creator.resubmitSuccess')}</p>
            <p className="creator-workspace__published-text">{tReview('creator.resubmitSuccessBody')}</p>
            <div className="creator-workspace__published-actions">
              <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
                {t('backToSessions')}
              </Link>
            </div>
          </div>
        ) : (
          <>
            {session.editorial?.feedback ? (
              <div className="studio-cr-lifecycle__feedback">
                <p className="studio-cr-block__title">{tReview('lifecycle.previousFeedback')}</p>
                <p className="studio-cr-prose">{session.editorial.feedback}</p>
              </div>
            ) : null}
            <p className="creator-workspace__section-lede">
              {pendingWork ? t('notReadyLede') : tReview('creator.resubmitLede')}
            </p>
            <WorkspaceReadinessChecklist readiness={readiness} />
            <label className="studio-form__field">
              <span>{tReview('creator.responseLabel')}</span>
              <textarea
                rows={4}
                value={creatorMessage}
                onChange={(event) => setCreatorMessage(event.target.value)}
                placeholder={tReview('creator.responsePlaceholder')}
                disabled={publishing}
              />
            </label>
            {publishControlError?.kind === 'cooldown' ? (
              <div className="creator-workspace__publish-notice" role="status">
                <p className="creator-workspace__publish-notice-title">
                  {publishControlError.retryAfterAt
                    ? t('cooldownWithTime', {
                        time: formatPublishAvailableAt(publishControlError.retryAfterAt, locale),
                      })
                    : t('cooldownNoTime')}
                </p>
              </div>
            ) : null}
            {publishError ? (
              <p className="studio-form__error" role="alert">
                {publishError}
              </p>
            ) : null}
            <div className="creator-workspace__share-actions">
              <button
                type="button"
                className="studio-form__submit creator-workspace__share-btn"
                disabled={pendingWork || publishing || !session.updated_at}
                onClick={() => {
                  setPublishError(null);
                  setConfirmOpen(true);
                }}
              >
                {tReview('creator.resubmitAction')}
              </button>
            </div>
            {confirmOpen ? (
              <StudioConfirmDialog
                open={confirmOpen}
                title={tReview('creator.resubmitConfirmTitle')}
                message={tReview('creator.resubmitConfirmBody')}
                cancelLabel={t('cancel')}
                confirmLabel={tReview('creator.resubmitAction')}
                confirmBusy={publishing}
                confirmBusyLabel={tReview('creator.resubmitting')}
                onCancel={onCancelConfirm}
                onConfirm={() => void onConfirmResubmit()}
              />
            ) : null}
          </>
        )}
      </section>
    );
  }

  if (isSubmitted) {
    return (
      <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
        <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
          {t('submittedTitle')}
        </h2>

        <div className="creator-workspace__published" role="status">
          <p className="creator-workspace__published-title">{t('submittedHeading')}</p>
          <p className="creator-workspace__published-text">{t('submittedText')}</p>

          <div className="creator-workspace__published-actions">
            <Link href="/studio?tab=sessions" className="creator-workspace__published-btn">
              {t('backToSessions')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="creator-workspace__section" aria-labelledby="workspace-publish-heading">
      <h2 id="workspace-publish-heading" className="creator-workspace__section-title">
        {submitForApproval ? t('readyTitleApproval') : t('readyTitle')}
      </h2>

      <p className="creator-workspace__section-lede">
        {publishable
          ? submitForApproval
            ? t('readyLedeApproval')
            : t('readyLede')
          : submitForApproval
            ? t('notReadyLedeApproval')
            : t('notReadyLede')}
      </p>

      <WorkspaceReadinessChecklist readiness={readiness} />

      {publishControlError?.kind === 'cooldown' ? (
        <div className="creator-workspace__publish-notice" role="status">
          <p className="creator-workspace__publish-notice-title">
            {publishControlError.retryAfterAt
              ? t('cooldownWithTime', {
                  time: formatPublishAvailableAt(publishControlError.retryAfterAt, locale),
                })
              : t('cooldownNoTime')}
          </p>
        </div>
      ) : null}

      {publishControlError?.kind === 'limit' ? (
        <div className="creator-workspace__publish-notice" role="status">
          <p className="creator-workspace__publish-notice-title">{t('limitTitle')}</p>
          <p className="creator-workspace__publish-notice-text">{t('limitBody')}</p>
        </div>
      ) : null}

      {publishError ? (
        <p className="studio-form__error" role="alert">
          {publishError}
        </p>
      ) : null}

      {isDraft ? (
        <div className="creator-workspace__share-actions">
          <button
            type="button"
            className="studio-form__submit creator-workspace__share-btn"
            disabled={!publishable || publishing}
            onClick={onPublishClick}
          >
            {publishable ? (submitForApproval ? t('publishApproval') : t('publish')) : t('completeFirst')}
          </button>
        </div>
      ) : null}

      {confirmOpen ? (
        <StudioConfirmDialog
          open={confirmOpen}
          title={submitForApproval ? t('confirmTitleApproval') : t('confirmTitle')}
          message={submitForApproval ? t('confirmTextApproval') : t('confirmText')}
          cancelLabel={t('cancel')}
          confirmLabel={submitForApproval ? t('publishApproval') : t('publish')}
          confirmBusy={publishing}
          confirmBusyLabel={submitForApproval ? t('publishingApproval') : t('publishing')}
          onCancel={onCancelConfirm}
          onConfirm={() => void onConfirmPublish()}
        />
      ) : null}
    </section>
  );
}
