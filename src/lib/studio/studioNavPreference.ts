export const STUDIO_NAV_COLLAPSED_KEY = 'inigo.studio.navCollapsed';
export const STUDIO_NAV_COLLAPSED_ATTR = 'data-studio-nav';

export function readStudioNavCollapsed(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): boolean {
  try {
    return storage?.getItem(STUDIO_NAV_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeStudioNavCollapsed(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  collapsed: boolean,
): void {
  try {
    storage?.setItem(STUDIO_NAV_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Preference is local only. Ignore quota or private-mode failures.
  }
}

export function applyStudioNavCollapsedAttribute(
  root: { setAttribute: (name: string, value: string) => void; removeAttribute: (name: string) => void },
  collapsed: boolean,
): void {
  if (collapsed) root.setAttribute(STUDIO_NAV_COLLAPSED_ATTR, 'collapsed');
  else root.removeAttribute(STUDIO_NAV_COLLAPSED_ATTR);
}

/** Runs before paint so a stored collapsed preference does not jump after hydration. */
export const STUDIO_NAV_COLLAPSED_BOOTSTRAP = `(function(){try{if(localStorage.getItem('${STUDIO_NAV_COLLAPSED_KEY}')==='1'){document.documentElement.setAttribute('${STUDIO_NAV_COLLAPSED_ATTR}','collapsed');}}catch(e){}})();`;
