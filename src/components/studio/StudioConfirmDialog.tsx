'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStudioLocale } from '@/contexts/StudioIntlContext';

type Props = {
  open: boolean;
  title: string;
  message: string;
  cancelLabel: string;
  confirmLabel: string;
  confirmBusy?: boolean;
  confirmDisabled?: boolean;
  confirmBusyLabel?: string;
  dialogClassName?: string;
  onCancel: () => void;
  onConfirm: () => void;
  children?: React.ReactNode;
};

export default function StudioConfirmDialog({
  open,
  title,
  message,
  cancelLabel,
  confirmLabel,
  confirmBusy = false,
  confirmDisabled = false,
  confirmBusyLabel,
  dialogClassName,
  onCancel,
  onConfirm,
  children,
}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  const { locale } = useStudioLocale();
  const dir = locale === 'he' ? 'rtl' : 'ltr';
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>('button')?.focus();
    return () => returnFocusRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmBusy) {
        onCancel();
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), summary, [tabindex]:not([tabindex="-1"])')];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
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

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="studio-confirm-dialog__backdrop"
      dir={dir}
      lang={locale}
      onClick={confirmBusy ? undefined : onCancel}
    >
      <div
        ref={dialogRef}
        className={`studio-confirm-dialog${dialogClassName ? ` ${dialogClassName}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={titleId} className="studio-confirm-dialog__title">
          {title}
        </h3>
        {children ? <div id={descriptionId}>{children}</div> : <p id={descriptionId} className="studio-confirm-dialog__text">{message}</p>}
        <div className="studio-confirm-dialog__actions">
          {dir === 'rtl' ? (
            <>
              <button
                type="button"
                className="studio-form__submit studio-confirm-dialog__btn"
                disabled={confirmBusy || confirmDisabled}
                onClick={onConfirm}
              >
                {confirmBusy && confirmBusyLabel ? confirmBusyLabel : confirmLabel}
              </button>
              <button
                type="button"
                className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary"
                disabled={confirmBusy}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary"
                disabled={confirmBusy}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                className="studio-form__submit studio-confirm-dialog__btn"
                disabled={confirmBusy || confirmDisabled}
                onClick={onConfirm}
              >
                {confirmBusy && confirmBusyLabel ? confirmBusyLabel : confirmLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
