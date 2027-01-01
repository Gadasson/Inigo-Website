'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import {
  approveContentReviewMediaReplacement,
  canApproveContentReviewMediaReplacement,
  fetchContentReviewSession,
  parseContentReviewApiFailure,
  rejectContentReviewMediaReplacement,
  type ContentReviewReplacementAsset,
  type ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';

type Props = {
  detail: ContentReviewSessionDetail;
  onUpdated: (detail: ContentReviewSessionDetail) => void;
  onReviewRefreshed: (detail: ContentReviewSessionDetail) => void;
  onNotice: (message: string) => void;
};

function fileSize(value: number | null, locale: string): string | null {
  if (value == null) return null;
  const units = ['B', 'KB', 'MB', 'GB'];
  let amount = value;
  let unit = 0;
  while (amount >= 1000 && unit < units.length - 1) {
    amount /= 1000;
    unit += 1;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(amount)} ${units[unit]}`;
}

export default function ContentReviewMediaReplacementPanel({ detail, onUpdated, onReviewRefreshed, onNotice }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const { getIdToken } = useAuth();
  const replacement = detail.media_replacement;
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const [confirmFlow, setConfirmFlow] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<'current' | 'proposed' | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [refreshingReview, setRefreshingReview] = useState(false);

  if (!replacement || detail.review_scope.kind !== 'media_replacement') return null;
  const activeReplacement = replacement;

  const needsFlow = replacement.approval.required_confirmation.includes('flow_metadata');
  const canApprove = canApproveContentReviewMediaReplacement(detail);
  const canRefreshApproval =
    !canApprove &&
    (replacement.approval.self_approval_required ||
      replacement.approval.blocking_reasons.some((item) => item.code === 'self_approval_permission_required'));
  const canReject = detail.permissions.permitted_actions.reject_media_replacement === true;
  const translate = (key: string, fallback = key) => (t.has(key) ? t(key as never) : fallback);

  async function refreshReview() {
    if (refreshingReview) return;
    setRefreshingReview(true);
    try {
      const token = await getIdToken();
      onReviewRefreshed(await fetchContentReviewSession(detail.id, token));
      setPreviewError(false);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setRefreshingReview(false);
    }
  }

  async function submit() {
    if (!replacement || !dialog || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const token = await getIdToken();
      let payload: ContentReviewSessionDetail;
      if (dialog === 'approve') {
        if (!canApprove || (needsFlow && !confirmFlow)) return;
        payload = await approveContentReviewMediaReplacement(
          detail.id,
          replacement.id,
          {
            generation: replacement.generation,
            ...(needsFlow
              ? {
                  confirm_flow_metadata: true as const,
                  confirmed_flow_metadata: {
                    flow_curation_state: detail.practice_flow.flow_curation_state ?? '',
                    flow_eligible: detail.practice_flow.flow_eligible,
                    flow_roles: detail.practice_flow.flow_roles,
                    energy_direction: detail.practice_flow.energy_direction ?? '',
                    intensity: detail.practice_flow.intensity ?? '',
                    recommended_next_categories: detail.practice_flow.recommended_next_categories,
                    avoid_after_categories: detail.practice_flow.avoid_after_categories,
                    recommended_next_session_ids: detail.practice_flow.recommended_next_session_ids,
                  },
                }
              : {}),
          },
          token,
        );
      } else {
        if (!reason.trim()) return;
        payload = await rejectContentReviewMediaReplacement(
          detail.id,
          replacement.id,
          { generation: replacement.generation, rejection_reason: reason.trim() },
          token,
        );
      }
      onUpdated(payload);
      setDialog(null);
      setConfirmFlow(false);
      setReason('');
      const successMessage =
        dialog === 'approve'
          ? `${t('mediaReview.approved')}${detail.review_status === 'offline' ? ` · ${t('mediaReview.stillOffline')}` : ''}`
          : t('mediaReview.rejected');
      setMessage(successMessage);
      onNotice(successMessage);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.code === 'stale_generation' || failure.status === 409) {
        await refreshReview();
        setDialog(null);
        setConfirmFlow(false);
        setError(t('mediaReview.stale'));
      } else {
        setError(failure.detail);
      }
    } finally {
      setBusy(false);
    }
  }

  function assetCard(kind: 'current' | 'proposed', asset: ContentReviewReplacementAsset) {
    const current = kind === 'current';
    const loaded = preview === kind;
    const previewLabel = t(current ? 'mediaReview.current' : 'mediaReview.proposed');
    return (
      <article className="studio-cr-media-compare__card">
        <h3>{previewLabel}</h3>
        <dl className="studio-cr-meta">
          <div className="studio-cr-meta__row">
            <dt>{t('mediaReview.duration')}</dt>
            <dd>{asset.duration_seconds == null ? t('mediaReview.notAvailable') : t('mediaReview.seconds', { count: asset.duration_seconds })}</dd>
          </div>
          <div className="studio-cr-meta__row">
            <dt>{t('mediaReview.fileSize')}</dt>
            <dd>{fileSize(asset.size_bytes, locale) ?? t('mediaReview.notAvailable')}</dd>
          </div>
          {asset.content_type ? <div className="studio-cr-meta__row"><dt>{t('mediaReview.format')}</dt><dd>{asset.content_type}</dd></div> : null}
          {Object.entries(asset.metadata).filter(([key, value]) => ['extension', 'width', 'height', 'bitrate', 'sample_rate', 'channels'].includes(key) && value != null && value !== '').map(([key, value]) => <div className="studio-cr-meta__row" key={key}><dt>{translate(`mediaReview.metadata.${key}`, key)}</dt><dd>{String(value)}</dd></div>)}
        </dl>
        {asset.preview_url ? (
          <>
            <button type="button" className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary" onClick={() => { setPreview(loaded ? null : kind); setPreviewError(false); }}>
              {t(loaded ? 'mediaReview.hidePreview' : 'mediaReview.showPreview')}
            </button>
            {loaded ? (
              activeReplacement.media_role === 'thumbnail' ? (
                <Image className="studio-cr-media-compare__image" src={asset.preview_url} alt={previewLabel} width={960} height={540} unoptimized onError={() => setPreviewError(true)} />
              ) : activeReplacement.media_role === 'audio' ? (
                <audio controls preload="none" src={asset.preview_url} onError={() => setPreviewError(true)} />
              ) : (
                <video controls preload="none" playsInline src={asset.preview_url} onError={() => setPreviewError(true)} />
              )
            ) : null}
          </>
        ) : <p className="studio-cr-empty-inline">{t('mediaReview.previewUnavailable')}</p>}
        {loaded && previewError ? <div className="studio-form__error" role="alert"><span>{t('mediaReview.previewExpired')}</span> <button type="button" className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary" onClick={() => void refreshReview()}>{t('retry')}</button></div> : null}
      </article>
    );
  }

  return (
    <section className="studio-cr-panel studio-cr-media-review" aria-labelledby="cr-media-review-title">
      <div className="studio-cr-panel__body">
        <div className="studio-cr-media-review__heading">
          <div>
            <h2 id="cr-media-review-title">{t('mediaReview.title')}</h2>
            <p>{translate(`mediaReview.roles.${replacement.media_role}`, replacement.media_role)} · {translate(`mediaReview.status.${replacement.status}`, replacement.status)}</p>
          </div>
          <span className="studio-cr-chip">{detail.review_status === 'offline' ? t('mediaReview.staysOffline') : t('mediaReview.currentAvailability', { state: t(detail.review_status === 'live' ? 'mediaReview.live' : 'mediaReview.notLive') })}</span>
        </div>
        <dl className="studio-cr-meta">
          <div className="studio-cr-meta__row"><dt>{t('mediaReview.creator')}</dt><dd>{detail.creator?.display_name || detail.creator?.username || t('mediaReview.notAvailable')}</dd></div>
          <div className="studio-cr-meta__row"><dt>{t('mediaReview.submittedBy')}</dt><dd>{replacement.submission.submitted_by?.display_name || t('mediaReview.notAvailable')}</dd></div>
          <div className="studio-cr-meta__row"><dt>{t('mediaReview.submittedAt')}</dt><dd>{replacement.submission.submitted_at ? formatSessionDate(replacement.submission.submitted_at, locale) : t('mediaReview.notAvailable')}</dd></div>
        </dl>
        <div className="studio-cr-media-compare">
          {assetCard('current', replacement.current)}
          {assetCard('proposed', replacement.proposed)}
        </div>
        {replacement.processing_error ? <p className="studio-form__error">{replacement.processing_error}</p> : null}
        {replacement.rejection_reason ? <p className="studio-cr-media-review__feedback"><strong>{t('mediaReview.feedback')}</strong> {replacement.rejection_reason}</p> : null}
        {replacement.approval.blocking_reasons.length ? <div className="studio-form__error"><strong>{t('mediaReview.blocked')}</strong><ul>{replacement.approval.blocking_reasons.map((item) => <li key={item.code}>{translate(`mediaReview.blockers.${item.code}`, item.message)}</li>)}</ul>{canRefreshApproval ? <button type="button" className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary" disabled={refreshingReview || busy} onClick={() => void refreshReview()}>{refreshingReview ? t('mediaReview.refreshing') : t('mediaReview.refreshPermissions')}</button> : null}</div> : null}
        {!replacement.approval.blocking_reasons.length && canRefreshApproval ? <div className="studio-cr-media-review__actions"><button type="button" className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary" disabled={refreshingReview || busy} onClick={() => void refreshReview()}>{refreshingReview ? t('mediaReview.refreshing') : t('mediaReview.refreshPermissions')}</button></div> : null}
        {message ? <p className="studio-form__success" role="status">{message}</p> : null}
        {error ? <p className="studio-form__error" role="alert">{error}</p> : null}
        <div className="studio-cr-media-review__actions">
          {canApprove ? <button type="button" className="studio-form__submit" onClick={() => { setError(''); setConfirmFlow(false); setDialog('approve'); }}>{t('mediaReview.approve')}</button> : null}
          {canReject ? <button type="button" className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary" onClick={() => { setError(''); setDialog('reject'); }}>{t('mediaReview.reject')}</button> : null}
        </div>
      </div>
      <StudioConfirmDialog
        open={dialog !== null}
        title={t(dialog === 'reject' ? 'mediaReview.rejectTitle' : 'mediaReview.approveTitle')}
        message={t(dialog === 'reject' ? 'mediaReview.rejectBody' : 'mediaReview.approveBody')}
        cancelLabel={t('workspace.stay')}
        confirmLabel={t(dialog === 'reject' ? 'mediaReview.reject' : 'mediaReview.approve')}
        confirmBusy={busy}
        confirmBusyLabel={t('mediaReview.submitting')}
        confirmDisabled={dialog === 'approve' ? needsFlow && !confirmFlow : !reason.trim()}
        onCancel={() => setDialog(null)}
        onConfirm={() => void submit()}
      >
        {dialog === 'reject' ? <label className="studio-form__field"><span>{t('mediaReview.reason')}</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label> : <>{replacement.approval.self_approval ? <p className="studio-cr-media-review__self-approval" role="note">{t('mediaReview.selfApprovalNotice')}</p> : null}{needsFlow ? <label className="studio-cr-media-review__confirm"><input type="checkbox" checked={confirmFlow} onChange={(event) => setConfirmFlow(event.target.checked)} />{t('mediaReview.confirmFlow')}</label> : <p className="studio-confirm-dialog__text">{t('mediaReview.approveBody')}</p>}</>}
      </StudioConfirmDialog>
    </section>
  );
}
