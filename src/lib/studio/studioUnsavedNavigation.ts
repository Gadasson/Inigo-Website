const dirtySources = new Set<string>();

export function setStudioUnsavedSource(id: string, dirty: boolean): void {
  if (dirty) dirtySources.add(id);
  else dirtySources.delete(id);
}

export function studioHasUnsavedChanges(): boolean {
  return dirtySources.size > 0;
}

export function resetStudioUnsavedSources(): void {
  dirtySources.clear();
}

export function confirmStudioNavigation(message: string): boolean {
  if (!studioHasUnsavedChanges()) return true;
  if (typeof window === 'undefined') return true;
  return window.confirm(message);
}
