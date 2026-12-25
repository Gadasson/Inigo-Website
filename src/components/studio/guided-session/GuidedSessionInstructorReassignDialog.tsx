'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import type { GuidedSessionOnBehalfAccess } from '@/lib/api/studioGuidedSessionOnBehalf';
import {
  proposedInstructorName,
  proposedPublicInstructorCredit,
  reassignmentConfirmationKind,
  selectionsMatch,
} from '@/lib/studio/guidedSessionInstructorReassignment';
import type { OwnershipSelection } from '@/lib/studio/guidedSessionOnBehalf';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';
import GuidedSessionInstructorPicker from '@/components/studio/guided-session/GuidedSessionInstructorPicker';
import GuidedSessionOwnershipPicker from '@/components/studio/guided-session/GuidedSessionOwnershipPicker';

type Props = {
  open: boolean;
  access: GuidedSessionOnBehalfAccess;
  current: OwnershipSelection;
  currentName: string;
  currentPhotoUrl?: string | null;
  currentPublicCredit: string;
  selfName: string;
  allowSelf: boolean;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (selection: OwnershipSelection) => void;
  onAuthorizationLost?: () => void;
};

export default function GuidedSessionInstructorReassignDialog({
  open,
  access,
  current,
  currentName,
  currentPhotoUrl,
  currentPublicCredit,
  selfName,
  allowSelf,
  busy = false,
  error = null,
  onCancel,
  onConfirm,
  onAuthorizationLost,
}: Props) {
  const t = useTranslations('reassign');
  const titleId = useId();
  const { locale } = useStudioLocale();
  const dir = locale === 'he' ? 'rtl' : 'ltr';
  const [draft, setDraft] = useState<OwnershipSelection>(current);
  const [step, setStep] = useState<'select' | 'confirm'>('select');

  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    if (!open) return;
    setDraft(currentRef.current);
    setStep('select');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const proposedName = proposedInstructorName(draft, selfName, access.platformDisplayName);
  const proposedCredit = proposedPublicInstructorCredit(draft, currentPublicCredit, selfName);
  const confirmationKind = reassignmentConfirmationKind(draft);
  const canContinue =
    !selectionsMatch(current, draft) && (draft.kind !== 'instructor' || Boolean(draft.instructor));

  return createPortal(
    <div
      className="studio-confirm-dialog__backdrop"
      dir={dir}
      lang={locale}
      onClick={busy ? undefined : onCancel}
    >
      <div
        className="studio-confirm-dialog studio-reassign-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={titleId} className="studio-confirm-dialog__title">
          {step === 'confirm' ? t('confirmTitle') : t('dialogTitle')}
        </h3>

        {step === 'select' ? (
          <>
            <GuidedSessionOwnershipPicker
              value={draft.kind}
              disabled={busy}
              allowSelf={allowSelf}
              onChange={(kind) => {
                if (kind === 'instructor') {
                  setDraft({
                    kind: 'instructor',
                    instructor: draft.kind === 'instructor' ? draft.instructor : current.instructor,
                  });
                  return;
                }
                setDraft({ kind, instructor: null });
              }}
            />
            {draft.kind === 'instructor' ? (
              <GuidedSessionInstructorPicker
                access={access}
                disabled={busy}
                onAuthorizationLost={onAuthorizationLost}
                onSelect={(instructor) => setDraft({ kind: 'instructor', instructor })}
              />
            ) : null}
            {draft.kind === 'instructor' && draft.instructor ? (
              <p className="studio-reassign-dialog__selected">
                {t('selectedInstructor', { name: draft.instructor.displayName })}
              </p>
            ) : null}
          </>
        ) : (
          <div className="studio-reassign-dialog__confirm">
            <div className="studio-reassign-dialog__compare">
              <div>
                <p className="studio-reassign-dialog__label">{t('currentLabel')}</p>
                <div className="studio-instructor-identity__row">
                  <GuidedSessionInstructorAvatar name={currentName} photoUrl={currentPhotoUrl} size="md" />
                  <bdi className="studio-instructor-identity__name">{currentName}</bdi>
                </div>
              </div>
              <div>
                <p className="studio-reassign-dialog__label">{t('proposedLabel')}</p>
                <div className="studio-instructor-identity__row">
                  <GuidedSessionInstructorAvatar
                    name={proposedName}
                    photoUrl={draft.kind === 'instructor' ? draft.instructor?.photoUrl : null}
                    size="md"
                  />
                  <bdi className="studio-instructor-identity__name">{proposedName}</bdi>
                </div>
              </div>
            </div>
            <p className="studio-confirm-dialog__text">{t('confirmAssign', { name: proposedName })}</p>
            <p className="studio-confirm-dialog__text">{t('confirmPreserve')}</p>
            {confirmationKind === 'linked' ? (
              <p className="studio-confirm-dialog__text">{t('confirmLinked', { name: proposedName })}</p>
            ) : null}
            {confirmationKind === 'unlinked' ? (
              <p className="studio-confirm-dialog__text">{t('confirmUnlinked', { name: proposedName })}</p>
            ) : null}
            {confirmationKind === 'platform' ? (
              <>
                <p className="studio-confirm-dialog__text">{t('confirmPlatform')}</p>
                <p className="studio-reassign-dialog__label">{t('publicCreditLabel')}</p>
                <bdi className="studio-instructor-identity__name">{proposedCredit}</bdi>
                <p className="studio-confirm-dialog__text">
                  {t('confirmPlatformCredit', { credit: proposedCredit })}
                </p>
              </>
            ) : null}
            {confirmationKind === 'self' ? (
              <p className="studio-confirm-dialog__text">{t('confirmSelf')}</p>
            ) : null}
          </div>
        )}

        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="studio-confirm-dialog__actions">
          <button
            type="button"
            className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary"
            disabled={busy}
            onClick={onCancel}
          >
            {t('cancel')}
          </button>
          {step === 'select' ? (
            <button
              type="button"
              className="studio-form__submit studio-confirm-dialog__btn"
              disabled={busy || !canContinue}
              onClick={() => setStep('confirm')}
            >
              {t('continue')}
            </button>
          ) : (
            <button
              type="button"
              className="studio-form__submit studio-confirm-dialog__btn"
              disabled={busy}
              onClick={() => onConfirm(draft)}
            >
              {busy ? t('confirmBusy') : t('confirmAction')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
