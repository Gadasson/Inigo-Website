'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import DailyQuotesQuotePicker from '@/components/studio/daily-quotes/DailyQuotesQuotePicker';
import {
  createDailyQuotePlacement,
  parseDailyQuotesApiFailure,
  updateDailyQuotePlacement,
  type DailyQuotePlacement,
  type DailyQuoteSummary,
} from '@/lib/api/studioDailyQuotes';
import {
  canPublishDailyQuotes,
  canScheduleQuote,
  isFuturePlacementDate,
  tomorrowIsoDate,
} from '@/lib/studio/dailyQuotesEditor';

export type DailyQuotesScheduleDialogProps = {
  open: boolean;
  today: string;
  initialDate?: string;
  initialQuote?: DailyQuoteSummary | null;
  editingPlacement?: DailyQuotePlacement | null;
  lockQuote?: boolean;
  unpublishedHint?: string | null;
  onClose: () => void;
  onSaved: (result: { updated: boolean }) => void;
};

export default function DailyQuotesScheduleDialog({
  open,
  today,
  initialDate = '',
  initialQuote = null,
  editingPlacement = null,
  lockQuote = false,
  unpublishedHint = null,
  onClose,
  onSaved,
}: DailyQuotesScheduleDialogProps) {
  const t = useTranslations('dailyQuotes');
  const { getIdToken } = useAuth();
  const { dailyQuotes } = useStudioAccess();
  const { locale } = useStudioLocale();
  const canPublish = canPublishDailyQuotes(dailyQuotes);
  const titleId = useId();
  const dateRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState(initialDate);
  const [selected, setSelected] = useState<DailyQuoteSummary | null>(initialQuote);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(initialDate);
    setSelected(initialQuote);
    setError(null);
    setSaving(false);
  }, [open, initialDate, initialQuote]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((node) => node.offsetParent !== null || node === document.activeElement);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => dateRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
      previouslyFocused?.focus();
    };
  }, [open, onClose, saving]);

  const minDate = today ? tomorrowIsoDate(today) : '';
  const dir = locale === 'he' ? 'rtl' : 'ltr';

  const submit = async () => {
    if (!canPublish) return;
    if (!selected || !canScheduleQuote(selected)) {
      setError(t('schedulePublishedOnly'));
      return;
    }
    if (!today || !isFuturePlacementDate(date, today)) {
      setError(t('futureDateRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (editingPlacement) {
        await updateDailyQuotePlacement(
          editingPlacement.id,
          { quote_id: selected.id, placement_date: date },
          token,
        );
      } else {
        await createDailyQuotePlacement({ quote_id: selected.id, placement_date: date }, token);
      }
      onSaved({ updated: Boolean(editingPlacement) });
    } catch (err) {
      const failure = parseDailyQuotesApiFailure(err);
      setError(failure.code === 'special_date_taken' ? t('specialDateTaken') : failure.detail);
    } finally {
      setSaving(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="studio-confirm-dialog__backdrop studio-dq-dialog__backdrop"
      dir={dir}
      lang={locale}
      onClick={saving ? undefined : onClose}
    >
      <div
        ref={dialogRef}
        className="studio-dq-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="studio-dq-dialog__title">
          {t('scheduleDialogTitle')}
        </h2>
        <div className="studio-dq-dialog__body">
          {unpublishedHint ? <p className="studio-dd-day__hint">{unpublishedHint}</p> : null}
          {!canPublish ? <p className="studio-dd-day__hint">{t('publisherOnlyScheduling')}</p> : null}
          <label className="studio-form__field">
            <span>{t('placementDate')}</span>
            <input
              ref={dateRef}
              type="date"
              min={minDate || undefined}
              value={date}
              disabled={!canPublish || saving}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <DailyQuotesQuotePicker
            selected={selected}
            onSelect={setSelected}
            locked={lockQuote}
          />
          {error ? (
            <p className="studio-form__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="studio-dq-dialog__actions">
          <button
            type="button"
            className="studio-form-page__secondary"
            disabled={saving}
            onClick={onClose}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            className="studio-form__submit"
            disabled={!canPublish || saving || !selected || !date}
            onClick={() => void submit()}
          >
            {saving ? t('saving') : editingPlacement ? t('updatePlacement') : t('scheduleToSpecialDate')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
