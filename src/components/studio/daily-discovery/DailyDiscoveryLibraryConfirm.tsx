'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import type { DiscoveryLibraryChange, DiscoveryLibraryPublication } from '@/lib/api/studioDailyDiscovery';
import { LIBRARY_TEXT_LIMITS, libraryTextLength } from '@/lib/studio/dailyDiscoveryLibrary';

export default function DailyDiscoveryLibraryConfirm({
  change, source, onCancel, onConfirm,
}: {
  change: DiscoveryLibraryChange;
  source?: DiscoveryLibraryPublication;
  onCancel: () => void;
  onConfirm: (change: DiscoveryLibraryChange) => void;
}) {
  const t = useTranslations('dailyDiscovery.library');
  const format = useFormatter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const withdrawal = change.kind === 'withdraw';
  const reasonLength = libraryTextLength(reason.trim());
  const valid = !withdrawal || (acknowledged && reasonLength > 0 && reasonLength <= LIBRARY_TEXT_LIMITS.reason);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} className="studio-dd-library-dialog" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`} onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <form className="studio-dd-library-fields" onSubmit={(event) => {
        event.preventDefault();
        if (valid) onConfirm(withdrawal ? { kind: 'withdraw', reason: reason.trim() } : change);
      }}>
        <h2 id={`${id}-title`}>{t(`confirmTitle.${change.kind}`)}</h2>
        <p id={`${id}-description`}>{t(withdrawal ? 'withdrawExplain' : 'scheduleExplain')}</p>
        {source && <p>{t('restoreSource', {
          operation: t(`operations.${source.kind}`),
          date: format.dateTime(new Date(source.created_at), { dateStyle: 'medium', timeStyle: 'short' }),
        })}</p>}
        {withdrawal && (
          <>
            <label className="studio-form__field">
              <span>{t('reason')}</span>
              <textarea dir="auto" value={reason} onChange={(event) => setReason(event.target.value)} required
                aria-invalid={reasonLength > LIBRARY_TEXT_LIMITS.reason || undefined}
                aria-describedby={`${id}-count`} />
              <small id={`${id}-count`}>{t('count', { count: reasonLength, limit: LIBRARY_TEXT_LIMITS.reason })}</small>
            </label>
            <label className="studio-dd-filter">
              <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
              <span>{t('withdrawAcknowledge')}</span>
            </label>
          </>
        )}
        <div className="studio-dd-actions">
          <button type="button" autoFocus className="studio-form-page__secondary" onClick={onCancel}>{t('cancel')}</button>
          <button type="submit" className={withdrawal ? 'studio-form-page__secondary studio-dd-library-danger' : 'studio-form-page__primary'}
            disabled={!valid}>{t(`operationAction.${change.kind}`)}</button>
        </div>
      </form>
    </dialog>
  );
}
