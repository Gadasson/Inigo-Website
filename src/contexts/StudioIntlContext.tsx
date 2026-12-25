'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../messages/studio.en.json';
import heMessages from '../../messages/studio.he.json';
import {
  DEFAULT_STUDIO_LOCALE,
  STUDIO_LOCALE_STORAGE_KEY,
  STUDIO_LOCALES,
  STUDIO_SITE_LOCALE_STORAGE_KEY,
  isStudioLocale,
  parseStudioLocale,
  studioLocaleCookieHeader,
  type StudioLocale,
} from '@/lib/studio/studioLocale';

/**
 * Studio UI locale — independent from the marketing site locale and from the
 * guided session *content* language field. Studio lives outside the `[locale]`
 * route tree, so it manages its own locale, persistence, and text direction.
 */
export type { StudioLocale };
export { STUDIO_LOCALES };

/** Fixed timezone so SSR and client date formatting stay in sync. */
const STUDIO_TIME_ZONE = 'Asia/Jerusalem';

const MESSAGES: Record<StudioLocale, Record<string, unknown>> = {
  en: enMessages,
  he: heMessages,
};

type StudioLocaleContextValue = {
  locale: StudioLocale;
  setLocale: (locale: StudioLocale) => void;
  toggleLocale: () => void;
  hydrateLocale: () => void;
};

const StudioLocaleContext = createContext<StudioLocaleContextValue | undefined>(undefined);

/** Match next-intl / Accept-Language: Hebrew browsers → he, otherwise en. */
function detectBrowserStudioLocale(): StudioLocale {
  if (typeof navigator === 'undefined') {
    return DEFAULT_STUDIO_LOCALE;
  }

  const languages = navigator.languages?.length
    ? navigator.languages
    : [navigator.language];

  for (const language of languages) {
    const code = language.toLowerCase().split('-')[0];
    if (code === 'he' || code === 'iw') {
      return 'he';
    }
  }

  return DEFAULT_STUDIO_LOCALE;
}

function readPersistedStudioLocale(): StudioLocale | null {
  try {
    const stored = localStorage.getItem(STUDIO_LOCALE_STORAGE_KEY);
    if (isStudioLocale(stored)) {
      return stored;
    }

    // Honor marketing-site language when the user already chose one there.
    const siteLocale = localStorage.getItem(STUDIO_SITE_LOCALE_STORAGE_KEY);
    if (isStudioLocale(siteLocale)) {
      return siteLocale;
    }
  } catch {
    /* localStorage unavailable */
  }

  return null;
}

function persistStudioLocale(locale: StudioLocale) {
  try {
    localStorage.setItem(STUDIO_LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore persistence failures */
  }

  try {
    document.cookie = studioLocaleCookieHeader(locale);
  } catch {
    /* ignore cookie failures */
  }
}

export function StudioIntlProvider({
  children,
  initialLocale = DEFAULT_STUDIO_LOCALE,
}: {
  children: ReactNode;
  initialLocale?: StudioLocale;
}) {
  // Cookie-backed initial locale keeps SSR and the first client render identical.
  // Stored/browser locale is applied only after the Suspense tree has hydrated.
  const [locale, setLocaleState] = useState<StudioLocale>(
    parseStudioLocale(initialLocale) ?? DEFAULT_STUDIO_LOCALE,
  );

  const hydrateLocale = useCallback(() => {
    const next = readPersistedStudioLocale() ?? detectBrowserStudioLocale();
    setLocaleState(next);
    persistStudioLocale(next);
  }, []);

  const setLocale = useCallback((next: StudioLocale) => {
    setLocaleState(next);
    persistStudioLocale(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'en' ? 'he' : 'en');
  }, [locale, setLocale]);

  const dir: 'rtl' | 'ltr' = locale === 'he' ? 'rtl' : 'ltr';

  const value = useMemo(
    () => ({ locale, setLocale, toggleLocale, hydrateLocale }),
    [locale, setLocale, toggleLocale, hydrateLocale],
  );

  return (
    <StudioLocaleContext.Provider value={value}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone={STUDIO_TIME_ZONE}>
        <div className="studio-root" dir={dir} lang={locale}>
          {children}
        </div>
      </NextIntlClientProvider>
    </StudioLocaleContext.Provider>
  );
}

/**
 * Apply persisted/browser locale after StudioGate hydrates. StudioGate uses
 * `useSearchParams()`, so it can hydrate later than this provider. Switching
 * language in the provider mount effect made the loading label disagree with SSR.
 */
export function StudioLocaleSync() {
  const { hydrateLocale } = useStudioLocale();

  useEffect(() => {
    hydrateLocale();
  }, [hydrateLocale]);

  return null;
}

export function useStudioLocale(): StudioLocaleContextValue {
  const context = useContext(StudioLocaleContext);
  if (context === undefined) {
    throw new Error('useStudioLocale must be used within a StudioIntlProvider');
  }
  return context;
}
