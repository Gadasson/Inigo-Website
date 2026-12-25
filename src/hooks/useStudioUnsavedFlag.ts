'use client';

import { useEffect } from 'react';
import { setStudioUnsavedSource } from '@/lib/studio/studioUnsavedNavigation';

/** Lets the shared Studio layout confirm before leaving a dirty editor. */
export function useStudioUnsavedFlag(id: string, dirty: boolean): void {
  useEffect(() => {
    setStudioUnsavedSource(id, dirty);
    return () => setStudioUnsavedSource(id, false);
  }, [dirty, id]);
}
