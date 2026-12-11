'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { PLAY_STORE_URL } from '@/lib/appLinks';
import { detectAppDownloadPlatform } from '@/lib/appDownloadRedirect';
import { detectInAppBrowser, resolveOpenInAppHref, type InAppBrowser } from '@/lib/openInApp';

type Props = {
  /** Public https canonical / Universal Link (SSR href + desktop). */
  httpsUrl: string;
  className?: string;
  children?: ReactNode;
};

/** If the page is still in front after this long, the app did not take over. */
const APP_HANDOFF_TIMEOUT_MS = 1600;

type Fallback = { browser: InAppBrowser | 'safari' };

function fallbackCopy({ browser }: Fallback): string {
  switch (browser) {
    case 'instagram':
      return 'Instagram’s browser did not hand this link to Inigo. Tap ••• at the top right, choose “Open in external browser”, then tap Open in Inigo again in Safari.';
    case 'facebook':
      return 'Facebook’s browser did not hand this link to Inigo. Tap ••• at the top right, choose “Open in external browser”, then tap Open in Inigo again in Safari.';
    case 'other':
      return 'This app’s browser did not hand the link to Inigo. Open this page in Safari from the browser menu, then tap Open in Inigo again.';
    default:
      return 'Inigo did not open. If the app is not on this iPhone yet, you can get it from the App Store.';
  }
}

/**
 * Share-landing primary CTA.
 *
 * Default href is always the public https URL (crawlers, SSR, desktop).
 * On Android, click goes through an Intent URL so Chrome / WhatsApp in-app
 * browsers can open the installed app — same-origin https will not.
 * On iOS, click goes through inigo:// because a same-domain https tap never
 * triggers a Universal Link. If the page is still visible afterwards, a hint
 * explains how to continue; the App Store stays a separate, explicit choice.
 */
export default function OpenInInigoButton({
  httpsUrl,
  className,
  children = 'Open in Inigo',
}: Props) {
  const [fallback, setFallback] = useState<Fallback | null>(null);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    function cancel() {
      if (document.visibilityState === 'hidden' && timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    document.addEventListener('visibilitychange', cancel);
    window.addEventListener('pagehide', cancel);
    return () => {
      document.removeEventListener('visibilitychange', cancel);
      window.removeEventListener('pagehide', cancel);
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    const platform = detectAppDownloadPlatform(navigator.userAgent);
    if (platform !== 'android' && platform !== 'ios') return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.button !== 0) return;

    event.preventDefault();
    setFallback(null);
    setCopied(false);

    if (platform === 'ios') {
      const browser = detectInAppBrowser(navigator.userAgent) ?? 'safari';
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (document.visibilityState === 'visible') setFallback({ browser });
      }, APP_HANDOFF_TIMEOUT_MS);
    }

    window.location.href = resolveOpenInAppHref(httpsUrl, navigator.userAgent, PLAY_STORE_URL);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(httpsUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <a className={className} href={httpsUrl} onClick={handleClick}>
        {children}
      </a>
      {fallback ? (
        <div className="gss__notice" role="status" style={{ margin: 0 }}>
          <p style={{ margin: 0 }}>{fallbackCopy(fallback)}</p>
          {fallback.browser !== 'safari' ? (
            <button
              type="button"
              className="gss__store"
              style={{ marginTop: '0.5rem', cursor: 'pointer', background: 'transparent', fontFamily: 'inherit' }}
              onClick={copyLink}
            >
              {copied ? 'Link copied — paste it in Safari' : 'Copy link for Safari'}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
