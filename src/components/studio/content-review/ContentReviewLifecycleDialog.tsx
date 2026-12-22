'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStudioLocale } from '@/contexts/StudioIntlContext';

type Props = {
  open: boolean;
  title: string;
  supportingText: string;
  visibilityNote: string;
  fieldLabel: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  cancelLabel: string;
  confirmLabel: string;
  confirmBusy?: boolean;
  confirmBusyLabel?: string;
  confirmDisabled?: boolean;
  error?: string | null;
  confirmationLabel?: string;
  confirmed?: boolean;
  onConfirmedChange?: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function ContentReviewLifecycleDialog({
  open,
  title,
  supportingText,
  visibilityNote,
  fieldLabel,
  placeholder,
  value,
  onChange,
  cancelLabel,
  confirmLabel,
  confirmBusy = false,
  confirmBusyLabel,
  confirmDisabled = false,
  error,
  confirmationLabel,
  confirmed = false,
  onConfirmedChange,
  onCancel,
  onConfirm,
}: Props) {
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const errorId = useId();
  const confirmId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { locale } = useStudioLocale();
  const dir = locale === 'he' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => textareaRef.current?.focus(), 20);
    return () => window.clearTimeout(handle);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmBusy) onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, confirmBusy, onCancel]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const requiresConfirmation = Boolean(confirmationLabel);
  const disabled =
    confirmBusy ||
    confirmDisabled ||
    value.trim().length === 0 ||
    (requiresConfirmation && confirmed !== true);

  return createPortal(
    <div
      className="studio-confirm-dialog__backdrop"
      dir={dir}
      lang={locale}
      onClick={confirmBusy ? undefined : onCancel}
    >
      <div
        className="studio-confirm-dialog studio-cr-lifecycle-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={noteId}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={titleId} className="studio-confirm-dialog__title">
          {title}
        </h3>
        <p className="studio-confirm-dialog__text">{supportingText}</p>
        <p id={noteId} className="studio-cr-lifecycle-dialog__note">
          {visibilityNote}
        </p>
        <label className="studio-form__field" htmlFor={fieldId}>
          <span>{fieldLabel}</span>
          <textarea
            id={fieldId}
            ref={textareaRef}
            rows={5}
            value={value}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            disabled={confirmBusy}
            required
          />
        </label>
        {confirmationLabel ? (
          <label className="studio-cr-lifecycle-dialog__confirm" htmlFor={confirmId}>
            <input
              id={confirmId}
              type="checkbox"
              checked={confirmed}
              onChange={(event) => onConfirmedChange?.(event.target.checked)}
              disabled={confirmBusy}
            />
            <span>{confirmationLabel}</span>
          </label>
        ) : null}
        {error ? (
          <p id={errorId} className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="studio-confirm-dialog__actions">
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            onClick={onCancel}
            disabled={confirmBusy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="studio-form__submit"
            onClick={onConfirm}
            disabled={disabled}
          >
            {confirmBusy ? confirmBusyLabel ?? confirmLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
