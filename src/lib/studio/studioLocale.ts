/**
 * Studio UI locale helpers shared by the server layout and the client provider.
 * Studio sits outside the `[locale]` marketing tree, so locale is stored in a
 * cookie the server can read during SSR.
 */

export type StudioLocale = 'en' | 'he';

export const STUDIO_LOCALES: StudioLocale[] = ['en', 'he'];

export const DEFAULT_STUDIO_LOCALE: StudioLocale = 'en';

export const STUDIO_LOCALE_STORAGE_KEY = 'inigo-studio-locale';

export const STUDIO_LOCALE_COOKIE = 'inigo-studio-locale';

export const STUDIO_SITE_LOCALE_STORAGE_KEY = 'inigo-locale';

export function isStudioLocale(value: unknown): value is StudioLocale {
  return value === 'en' || value === 'he';
}

export function parseStudioLocale(value: unknown): StudioLocale | null {
  return isStudioLocale(value) ? value : null;
}

/** Cookie wins so SSR and the first client render use the same language. */
export function resolveStudioSsrLocale(cookieValue: unknown): StudioLocale {
  return parseStudioLocale(cookieValue) ?? DEFAULT_STUDIO_LOCALE;
}

export function studioLocaleCookieHeader(locale: StudioLocale): string {
  return `${STUDIO_LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}
