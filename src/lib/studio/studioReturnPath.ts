/**
 * Validated Studio return paths for login and email deep links.
 * Only same-origin Studio destinations are accepted. Auth credentials never
 * belong in these URLs.
 */

export const STUDIO_HOME_PATH = '/studio';
export const STUDIO_LOGIN_PATH = '/studio/login';
export const STUDIO_RETURN_PARAM = 'returnTo';

const STUDIO_ORIGIN = 'https://studio.local';
const BLOCKED_QUERY_KEYS = /token|authorization|credential|password|secret|idtoken/i;

export type StudioAccessPhase =
  | 'idle'
  | 'loading'
  | 'connected'
  | 'denied'
  | 'offline'
  | 'error';

export type StudioGatePlan =
  | { action: 'stay' }
  | { action: 'wait' }
  | { action: 'login'; href: string }
  | { action: 'return'; href: string };

function decodeReturnPath(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  if (/%[0-9A-Fa-f]{2}/.test(value)) {
    try {
      value = decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  return value.trim() || null;
}

function hasUnsafeCharacters(value: string): boolean {
  return (
    value.includes('\\') ||
    value.includes('@') ||
    value.includes('\0') ||
    /\s/.test(value) ||
    value.includes('//')
  );
}

function sanitizeSearch(search: string): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  for (const key of [...params.keys()]) {
    if (BLOCKED_QUERY_KEYS.test(key)) params.delete(key);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function currentStudioLocation(pathname: string, search = ''): string {
  const query = search.startsWith('?') ? search : search ? `?${search}` : '';
  return `${pathname}${query}`;
}

export function validateStudioReturnPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const decoded = decodeReturnPath(raw);
  if (!decoded) return null;
  if (!decoded.startsWith('/')) return null;
  if (decoded.startsWith('//')) return null;
  if (hasUnsafeCharacters(decoded)) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return null;

  let url: URL;
  try {
    url = new URL(decoded, STUDIO_ORIGIN);
  } catch {
    return null;
  }

  if (url.origin !== STUDIO_ORIGIN) return null;
  if (url.username || url.password) return null;
  if (url.hash) return null;

  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (pathname !== STUDIO_HOME_PATH && !pathname.startsWith(`${STUDIO_HOME_PATH}/`)) {
    return null;
  }
  if (pathname === STUDIO_LOGIN_PATH || pathname.startsWith(`${STUDIO_LOGIN_PATH}/`)) {
    return null;
  }
  if (pathname.split('/').includes('..')) return null;

  return `${pathname}${sanitizeSearch(url.search)}`;
}

export function studioLoginHref(returnPath?: string | null): string {
  const safe = validateStudioReturnPath(returnPath);
  if (!safe) return STUDIO_LOGIN_PATH;
  const params = new URLSearchParams();
  params.set(STUDIO_RETURN_PARAM, safe);
  return `${STUDIO_LOGIN_PATH}?${params.toString()}`;
}

export function resolveStudioPostLoginPath(returnTo: string | null | undefined): string {
  return validateStudioReturnPath(returnTo) ?? STUDIO_HOME_PATH;
}

export function returnToFromSearch(search: string): string | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return params.get(STUDIO_RETURN_PARAM);
}

export type StudioGateAuthPhase =
  | 'initializing'
  | 'authenticated'
  | 'signed_out'
  | 'delayed'
  | 'failed';

export type StudioGateScreen =
  | 'auth_loading'
  | 'auth_delayed'
  | 'auth_failed'
  | 'login_form'
  | 'redirecting_to_sign_in'
  | 'checking_access'
  | 'redirecting'
  | 'access_denied'
  | 'access_error'
  | 'workspace';

/** What StudioGate may render. Protected workspace is only the confirmed case. */
export function studioGateScreen(options: {
  pathname: string;
  authPhase: StudioGateAuthPhase;
  accessState: StudioAccessPhase;
}): StudioGateScreen {
  const isLoginRoute = (options.pathname || STUDIO_HOME_PATH) === STUDIO_LOGIN_PATH;

  if (options.authPhase === 'initializing') return 'auth_loading';
  if (options.authPhase === 'delayed') return 'auth_delayed';
  if (options.authPhase === 'failed') return 'auth_failed';

  if (options.authPhase === 'signed_out') {
    return isLoginRoute ? 'login_form' : 'redirecting_to_sign_in';
  }

  if (options.accessState === 'denied') return 'access_denied';
  if (options.accessState === 'offline' || options.accessState === 'error') return 'access_error';
  if (options.accessState === 'idle' || options.accessState === 'loading') return 'checking_access';
  if (isLoginRoute) return 'redirecting';
  return 'workspace';
}

export function planStudioGateNavigation(options: {
  pathname: string;
  search?: string;
  signedIn: boolean;
  authLoading: boolean;
  accessState: StudioAccessPhase;
}): StudioGatePlan {
  const pathname = options.pathname || STUDIO_HOME_PATH;
  const search = options.search ?? '';
  const isLoginRoute = pathname === STUDIO_LOGIN_PATH;

  if (options.authLoading) return { action: 'wait' };

  if (!options.signedIn) {
    if (isLoginRoute) return { action: 'stay' };
    const destination = validateStudioReturnPath(currentStudioLocation(pathname, search));
    return { action: 'login', href: studioLoginHref(destination) };
  }

  if (!isLoginRoute) return { action: 'stay' };

  if (options.accessState === 'idle' || options.accessState === 'loading') {
    return { action: 'wait' };
  }
  if (options.accessState !== 'connected') return { action: 'stay' };

  return {
    action: 'return',
    href: resolveStudioPostLoginPath(returnToFromSearch(search)),
  };
}
