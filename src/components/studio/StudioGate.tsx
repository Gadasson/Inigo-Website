'use client';

import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import StudioAccessNotice from '@/components/studio/StudioAccessNotice';
import {
  STUDIO_LOGIN_PATH,
  planStudioGateNavigation,
} from '@/lib/studio/studioReturnPath';

function StudioLoading({ label }: { label: string }) {
  return (
    <div className="studio-loading" role="status" aria-live="polite">
      <span className="studio-loading__text">{label}</span>
    </div>
  );
}

export default function StudioGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { status, refresh } = useStudioAccess();
  const t = useTranslations('gate');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isLoginRoute = pathname === STUDIO_LOGIN_PATH;
  const search = searchParams.toString();
  const plan = planStudioGateNavigation({
    pathname,
    search,
    signedIn: Boolean(user),
    authLoading: loading,
    accessState: status.state,
  });

  const redirectHref =
    plan.action === 'login' || plan.action === 'return' ? plan.href : '';

  useEffect(() => {
    if (!redirectHref) return;
    router.replace(redirectHref);
  }, [redirectHref, router]);

  if (loading) {
    return <StudioLoading label={t('loading')} />;
  }

  if (!user && !isLoginRoute) {
    return <StudioLoading label={t('redirectingToSignIn')} />;
  }

  // Login route: signed-out visitors sign in; signed-in users wait for access
  // and then return to the validated destination.
  if (isLoginRoute) {
    if (!user) {
      return <>{children}</>;
    }
    if (status.state === 'denied') {
      return (
        <StudioAccessNotice
          variant="denied"
          message={status.message}
          onRetry={refresh}
        />
      );
    }
    if (status.state === 'offline' || status.state === 'error') {
      return <StudioAccessNotice variant="error" message={status.message} onRetry={refresh} />;
    }
    return <StudioLoading label={status.state === 'connected' ? t('redirecting') : t('checkingAccess')} />;
  }

  // Authenticated Studio routes: gate on the bootstrap/access signal so the
  // workspace never renders (or flashes) before access is known.
  if (status.state === 'idle' || status.state === 'loading') {
    return <StudioLoading label={t('checkingAccess')} />;
  }

  if (status.state === 'denied') {
    return (
      <StudioAccessNotice
        variant="denied"
        message={status.message}
        onRetry={refresh}
      />
    );
  }

  if (status.state === 'offline' || status.state === 'error') {
    return <StudioAccessNotice variant="error" message={status.message} onRetry={refresh} />;
  }

  return <>{children}</>;
}
