'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchDailyDiscoveryGuidedOptions,
  parseDailyDiscoveryApiFailure,
  type DailyDiscoveryGuidedOption,
  type DailyDiscoveryLanguage,
} from '@/lib/api/studioDailyDiscovery';
import { formatDurationClock } from '@/lib/studio/formatDuration';

type Props = {
  language: DailyDiscoveryLanguage;
  disabled?: boolean;
  selectedSessionId?: string;
  onSelect: (option: DailyDiscoveryGuidedOption) => void;
};

export default function DailyDiscoveryGuidedPicker({
  language,
  disabled = false,
  selectedSessionId,
  onSelect,
}: Props) {
  const { getIdToken } = useAuth();
  const t = useTranslations('dailyDiscovery');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DailyDiscoveryGuidedOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (disabled) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true);
        setError(null);
        try {
          const token = await getIdToken();
          const response = await fetchDailyDiscoveryGuidedOptions(
            { language, q: query, limit: 50 },
            token,
            controller.signal,
          );
          if (!controller.signal.aborted) setResults(response.results);
        } catch (err) {
          if (!controller.signal.aborted) setError(parseDailyDiscoveryApiFailure(err).detail);
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      })();
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, language, disabled, getIdToken]);

  return (
    <div className="studio-dd-guided-picker">
      <label className="studio-form__field">
        <span>{t('searchGuided')}</span>
        <input
          type="search"
          value={query}
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchGuidedPlaceholder')}
        />
      </label>
      {loading ? <p className="studio-session-list__status">{t('searching')}</p> : null}
      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="studio-dd-guided-picker__list">
        {results.map((row) => {
          const selected = row.session_id === selectedSessionId;
          return (
            <li key={row.session_id}>
              <button
                type="button"
                aria-pressed={selected}
                className={`studio-dd-guided-picker__item${
                  selected ? ' studio-dd-guided-picker__item--selected' : ''
                }`}
                disabled={disabled || !row.is_playable}
                onClick={() => onSelect(row)}
              >
                <span className="studio-dd-guided-picker__title" dir="auto">{row.title || row.session_id}</span>
                <span className="studio-dd-guided-picker__meta">
                  {row.duration_seconds != null
                    ? formatDurationClock(row.duration_seconds)
                    : t('durationUnknown')}
                  {' · '}
                  {row.access_tier}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!loading && results.length === 0 ? (
        <p className="studio-session-list__status">{t('noGuidedResults')}</p>
      ) : null}
    </div>
  );
}
