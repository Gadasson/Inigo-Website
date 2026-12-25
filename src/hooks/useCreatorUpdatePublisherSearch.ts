'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  parseCreatorUpdateApiFailure,
  searchCreatorUpdatePublishers,
} from '@/lib/api/studioCreatorUpdates';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import {
  CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT,
  creatorUpdateFailureMessageKey,
  type CreatorUpdatePublisherOption,
  type CreatorUpdatePublisherSearchQuery,
} from '@/lib/studio/creatorUpdate';
import { creatorUpdatePublisherCache } from '@/lib/studio/creatorUpdatePublisherCache';

const DEBOUNCE_MS = 280;

type SearchFn = typeof searchCreatorUpdatePublishers;

export function useCreatorUpdatePublisherSearch(
  enabled: boolean,
  search: SearchFn = searchCreatorUpdatePublishers,
) {
  const { user, getIdToken } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CreatorUpdatePublisherOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const userId = user?.uid ?? null;

  const runSearch = useCallback(
    async (nextQuery: string) => {
      if (!userId) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;
      const searchQuery: CreatorUpdatePublisherSearchQuery = {
        q: nextQuery,
        limit: CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT,
        offset: 0,
      };
      setLoading(true);
      setError(null);
      setErrorStatus(null);
      try {
        const payload = await creatorUpdatePublisherCache.load({
          userId,
          query: searchQuery,
          fetch: async () => {
            const token = await getIdToken();
            return search(token, searchQuery, controller.signal);
          },
        });
        if (requestId !== requestIdRef.current) return;
        setResults(payload.publishers);
      } catch (err) {
        if (controller.signal.aborted || requestId !== requestIdRef.current) return;
        setResults([]);
        const failure = parseCreatorUpdateApiFailure(err);
        const mapped = creatorUpdateFailureMessageKey(failure.reasonCode);
        setError(
          mapped === 'errorOnBehalfForbidden' || failure.status === 403
            ? 'on_behalf_forbidden'
            : parseStudioApiError(err),
        );
        setErrorStatus(err instanceof StudioApiError ? err.status : failure.status);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    },
    [getIdToken, search, userId],
  );

  useEffect(() => {
    creatorUpdatePublisherCache.isolateAccount(userId);
  }, [userId]);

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
    }, query.trim() ? DEBOUNCE_MS : 0);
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
