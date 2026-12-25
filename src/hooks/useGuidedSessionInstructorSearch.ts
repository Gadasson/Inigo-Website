'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  searchGuidedSessionInstructors,
  type GuidedSessionOnBehalfAccess,
  type PublicInstructorIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import { StudioApiError } from '@/lib/api/studioApiClient';

const DEBOUNCE_MS = 280;

type SearchFn = typeof searchGuidedSessionInstructors;

export function useGuidedSessionInstructorSearch(
  access: GuidedSessionOnBehalfAccess,
  enabled: boolean,
  search: SearchFn = searchGuidedSessionInstructors,
) {
  const { getIdToken } = useAuth();
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicInstructorIdentity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const accessRef = useRef(access);
  accessRef.current = access;
  const accessKey = [
    access.canCreate ? '1' : '0',
    access.instructorSearchPath ?? '',
    access.listScopeParam ?? '',
    access.platformDisplayName,
  ].join('|');

  const runSearch = useCallback(
    async (nextQuery: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError(null);
      setErrorStatus(null);
      try {
        const token = await getIdToken();
        // accessKey tracks the grant fields that affect this request.
        void accessKey;
        const rows = await search(accessRef.current, {
          q: nextQuery,
          locale,
          token,
          signal: controller.signal,
        });
        if (requestId !== requestIdRef.current) return;
        setResults(rows);
      } catch (err) {
        if (controller.signal.aborted || requestId !== requestIdRef.current) return;
        setResults([]);
        setError(parseStudioApiError(err));
        setErrorStatus(err instanceof StudioApiError ? err.status : null);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    },
    [accessKey, getIdToken, locale, search],
  );

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      requestIdRef.current += 1;
      setResults([]);
      setLoading(false);
      setError(null);
      setErrorStatus(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(query);
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [enabled, query, runSearch]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const retry = useCallback(() => {
    void runSearch(query);
  }, [query, runSearch]);

  return {
    query,
    setQuery,
    results,
    loading,
    error,
    errorStatus,
    retry,
  };
}
