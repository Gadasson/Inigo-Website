'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  GuidedSessionOnBehalfAccess,
  PublicInstructorIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { distinguishingLabelForResult } from '@/lib/studio/guidedSessionOnBehalf';
import { useGuidedSessionInstructorSearch } from '@/hooks/useGuidedSessionInstructorSearch';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';
import type { searchGuidedSessionInstructors } from '@/lib/api/studioGuidedSessionOnBehalf';

type Props = {
  access: GuidedSessionOnBehalfAccess;
  disabled?: boolean;
  search?: typeof searchGuidedSessionInstructors;
  onSelect: (instructor: PublicInstructorIdentity) => void;
  onAuthorizationLost?: () => void;
};

export default function GuidedSessionInstructorPicker({
  access,
  disabled = false,
  search,
  onSelect,
  onAuthorizationLost,
}: Props) {
  const t = useTranslations('onBehalf');
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { query, setQuery, results, loading, error, errorStatus, retry } =
    useGuidedSessionInstructorSearch(access, !disabled, search);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [results]);

  useEffect(() => {
    if (errorStatus === 401 || errorStatus === 403) onAuthorizationLost?.();
  }, [errorStatus, onAuthorizationLost]);

  const activeId = results[activeIndex] ? `${listId}-option-${results[activeIndex].guideId}` : undefined;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      const selected = results[activeIndex];
      if (selected) {
        event.preventDefault();
        onSelect(selected);
      }
    } else if (event.key === 'Escape') {
      setQuery('');
    }
  };

  const empty = !loading && !error && results.length === 0;
  const statusText = useMemo(() => {
    if (loading) return t('searchLoading');
    if (empty) return query.trim() ? t('searchEmpty') : t('searchIdle');
    return null;
  }, [empty, loading, query, t]);

  return (
    <div className="studio-on-behalf-picker">
      <label className="studio-form__field" htmlFor={`${listId}-search`}>
        <span className="studio-form__legend">{t('selectInstructor')}</span>
        <input
          ref={inputRef}
          id={`${listId}-search`}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          value={query}
          disabled={disabled}
          placeholder={t('searchPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>

      {statusText ? (
        <p className="studio-session-list__status" role="status">
          {statusText}
        </p>
      ) : null}

      {error ? (
        <div className="studio-on-behalf-picker__error">
          <p className="studio-form__error" role="alert">
            {error}
          </p>
          <button type="button" className="studio-create-success__secondary" onClick={retry}>
            {t('searchRetry')}
          </button>
        </div>
      ) : null}

      {results.length > 0 ? (
        <ul id={listId} className="studio-on-behalf-picker__list" role="listbox" aria-label={t('selectInstructor')}>
          {results.map((instructor, index) => {
            const extra = distinguishingLabelForResult(instructor, results);
            const active = index === activeIndex;
            return (
              <li key={instructor.guideId} role="presentation">
                <button
                  type="button"
                  id={`${listId}-option-${instructor.guideId}`}
                  role="option"
                  aria-selected={active}
                  className={`studio-on-behalf-picker__option${
                    active ? ' studio-on-behalf-picker__option--active' : ''
                  }`}
                  disabled={disabled}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => onSelect(instructor)}
                >
                  <GuidedSessionInstructorAvatar
                    name={instructor.displayName}
                    photoUrl={instructor.photoUrl}
                  />
                  <span className="studio-on-behalf-picker__copy">
                    <span className="studio-on-behalf-picker__name">{instructor.displayName}</span>
                    {extra ? (
                      <span className="studio-on-behalf-picker__meta">{extra}</span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
