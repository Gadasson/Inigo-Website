'use client';

import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import StudioAccessNotice from '@/components/studio/StudioAccessNotice';
import StudioWorkspaceLayout from '@/components/studio/StudioWorkspaceLayout';
import { authLifecycleIsPending } from '@/lib/firebase/authLifecycle';
import {
  planStudioGateNavigation,
  studioGateScreen,
} from '@/lib/studio/studioReturnPath';

function StudioLoading({ label }: { label: string }) {
  return (
    <div className="studio-loading" role="status" aria-live="polite">
      <span className="studio-loading__text">{label}</span>
    </div>
  );
}

export default function StudioGate({ children }: { children: React.ReactNode }) {
  const { user, authStatus, retryAuth, retryingAuth } = useAuth();
  const { status, refresh } = useStudioAccess();
  const t = useTranslations('gate');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const search = searchParams.toString();
  const authPending = authLifecycleIsPending(authStatus);
  const plan = planStudioGateNavigation({
    pathname,
    search,
    signedIn: authStatus === 'authenticated' && Boolean(user),
    authLoading: authPending,
    accessState: status.state,
  });
  const screen = studioGateScreen({
    pathname,
    authPhase: authStatus,
    accessState: status.state,
  });

  const redirectHref =
    plan.action === 'login' || plan.action === 'return' ? plan.href : '';

  useEffect(() => {
    if (!redirectHref) return;
    router.replace(redirectHref);
  }, [redirectHref, router]);

  if (screen === 'auth_loading') {
    return <StudioLoading label={t('loading')} />;
  }

  if (screen === 'auth_delayed') {
    return (
      <StudioAccessNotice
        variant="auth_delayed"
        onRetry={retryAuth}
        retryDisabled={retryingAuth}
      />
    );
  }

  if (screen === 'auth_failed') {
    return (
      <StudioAccessNotice
        variant="auth_failed"
        onRetry={retryAuth}
        retryDisabled={retryingAuth}
      />
    );
  }

  if (screen === 'login_form') {
    return <>{children}</>;
  }

  if (screen === 'redirecting_to_sign_in') {
    return <StudioLoading label={t('redirectingToSignIn')} />;
  }

  if (screen === 'access_denied') {
    return (
      <StudioAccessNotice
        variant="denied"
        message={status.state === 'denied' ? status.message : undefined}
        onRetry={refresh}
      />
    );
  }

  if (screen === 'access_error') {
    if (status.state === 'offline') {
      return (
        <StudioAccessNotice
          variant="offline"
          timedOut={status.timedOut}
          onRetry={refresh}
        />
      );
    }
    return (
      <StudioAccessNotice
        variant="error"
        message={status.state === 'error' ? status.message : undefined}
        onRetry={refresh}
      />
    );
  }

  if (screen === 'checking_access') {
    return <StudioLoading label={t('checkingAccess')} />;
  }

  if (screen === 'redirecting') {
    return <StudioLoading label={t('redirecting')} />;
  }

  if (screen === 'workspace' && authStatus === 'authenticated' && user && status.state === 'connected') {
    return <StudioWorkspaceLayout>{children}</StudioWorkspaceLayout>;
  }

  return <StudioLoading label={t('loading')} />;
}
