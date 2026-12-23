'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';

type Props =
  | { variant: 'denied'; message?: string; onRetry: () => void; retryDisabled?: boolean }
  | { variant: 'error'; message?: string; onRetry: () => void; retryDisabled?: boolean }
  | { variant: 'offline'; message?: string; timedOut?: boolean; onRetry: () => void; retryDisabled?: boolean }
  | { variant: 'auth_delayed'; message?: string; onRetry: () => void; retryDisabled?: boolean }
  | { variant: 'auth_failed'; message?: string; onRetry: () => void; retryDisabled?: boolean };

/**
 * Calm, full-screen notice shown instead of the Studio workspace when a
 * signed-in user is not an approved creator (`denied`), the access check
 * could not complete (`error`), or authentication has not been confirmed.
 * The workspace is never rendered in these states.
 */
export default function StudioAccessNotice(props: Props) {
  const { user, signOut } = useAuth();
  const t = useTranslations('access');
  const authPending = props.variant === 'auth_delayed' || props.variant === 'auth_failed';

  const title =
    props.variant === 'denied'
      ? t('deniedTitle')
      : props.variant === 'auth_delayed'
        ? t('authDelayedTitle')
        : props.variant === 'auth_failed'
          ? t('authFailedTitle')
          : props.variant === 'offline'
            ? props.timedOut
              ? t('bootstrapDelayedTitle')
              : t('bootstrapOfflineTitle')
            : t('errorTitle');

  const body =
    props.variant === 'denied'
      ? t('deniedBody')
      : props.variant === 'auth_delayed'
        ? props.message || t('authDelayedBody')
        : props.variant === 'auth_failed'
          ? props.message || t('authFailedBody')
          : props.variant === 'offline'
            ? props.timedOut
              ? t('bootstrapDelayedBody')
              : t('bootstrapOfflineBody')
            : props.message || t('errorBody');

  return (
    <div
      className="studio-access"
      role={authPending ? 'status' : undefined}
      aria-live={authPending ? 'polite' : undefined}
    >
      <div className="studio-access__card">
        <div className="studio-access__brand">
          <Image
            src="/images/heart_logo_last.svg"
            alt="Inigo logo"
            width={40}
            height={40}
            priority
          />
          <span className="studio-access__brand-name">Inigo</span>
        </div>

        <h1 className="studio-access__title">{title}</h1>
        <p className="studio-access__subtitle">{body}</p>

        {user?.email ? (
          <p className="studio-access__account">
            {t('signedInAs')} <span>{user.email}</span>
          </p>
        ) : null}

        <div className="studio-access__actions">
          <button
            type="button"
            className="studio-access__btn studio-access__btn--primary"
            onClick={props.onRetry}
            disabled={props.retryDisabled}
          >
            {t('tryAgain')}
          </button>

          {authPending ? null : (
            <button
              type="button"
              className="studio-access__btn"
              onClick={() => signOut()}
            >
              {props.variant === 'denied' ? t('signOut') : t('signInDifferent')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
