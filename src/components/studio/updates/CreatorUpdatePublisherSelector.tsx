'use client';

import { useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';
import { useCreatorUpdatePublisherSearch } from '@/hooks/useCreatorUpdatePublisherSearch';
import {
  creatorUpdatePublisherSearchShouldLoad,
  type CreatorUpdateFormValues,
  type CreatorUpdatePublisherChoice,
  type CreatorUpdatePublisherOption,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';

type Props = {
  values: CreatorUpdateFormValues;
  record?: CreatorUpdateRecord | null;
  locked: boolean;
  disabled?: boolean;
  allowSelf: boolean;
  allowInigo: boolean;
  onChange: (patch: Partial<CreatorUpdateFormValues>) => void;
};

function publisherName(
  option: Pick<CreatorUpdatePublisherOption, 'displayName'>,
  fallback: string,
): string {
  return option.displayName.trim() || fallback;
}

export default function CreatorUpdatePublisherSelector({
  values,
  record = null,
  locked,
  disabled = false,
  allowSelf,
  allowInigo,
  onChange,
}: Props) {
  const t = useTranslations('updates');
  const listId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const searchEnabled = creatorUpdatePublisherSearchShouldLoad({
    locked,
    disabled,
    pickerOpen,
  });
  const { query, setQuery, results, loading, error, retry } =
    useCreatorUpdatePublisherSearch(searchEnabled);
  const fallbackName = t('publisherUnknown');
  const lockedName =
    record?.publisherDisplayName?.trim() ||
    values.publisherDisplayName.trim() ||
    fallbackName;
  const lockedPhoto = record?.publisherAvatarUrl || values.publisherAvatarUrl;
  const selectedName = values.publisherDisplayName.trim() || fallbackName;
  const compactOnBehalfOnly = !allowSelf && !allowInigo;
  const hasSelectedCreator =
    values.publisher === 'on_behalf' && values.publisherUserId != null && values.publisherUserId > 0;

  const choices = useMemo(() => {
    const next: CreatorUpdatePublisherChoice[] = [];
    if (allowSelf) next.push('self');
    if (allowInigo) next.push('inigo');
    next.push('on_behalf');
    return next;
  }, [allowInigo, allowSelf]);

  const openPicker = () => {
    if (locked || disabled) return;
    setPickerOpen(true);
    onChange({
      publisher: 'on_behalf',
      publisherUserId: values.publisher === 'on_behalf' ? values.publisherUserId : null,
      publisherDisplayName: values.publisher === 'on_behalf' ? values.publisherDisplayName : '',
      publisherAvatarUrl: values.publisher === 'on_behalf' ? values.publisherAvatarUrl : null,
    });
  };

  const selectChoice = (publisher: CreatorUpdatePublisherChoice) => {
    if (locked || disabled) return;
    if (publisher === 'on_behalf') {
      openPicker();
      return;
    }
    setPickerOpen(false);
    onChange({
      publisher,
      publisherUserId: null,
      publisherDisplayName: '',
      publisherAvatarUrl: null,
    });
  };

  const selectCreator = (option: CreatorUpdatePublisherOption) => {
    if (locked || disabled) return;
    setPickerOpen(false);
    onChange({
      publisher: 'on_behalf',
      publisherUserId: option.userId,
      publisherDisplayName: option.displayName,
      publisherAvatarUrl: option.avatarUrl,
    });
  };

  if (locked) {
    return (
      <section className="studio-update-publisher" aria-labelledby={`${listId}-locked`}>
        <h2 id={`${listId}-locked`} className="studio-on-behalf__legend">
          {t('publisherLegend')}
        </h2>
        <div className="studio-on-behalf-card">
          <GuidedSessionInstructorAvatar name={lockedName} photoUrl={lockedPhoto} />
          <div className="studio-on-behalf-card__copy">
            <p className="studio-on-behalf-card__name">{lockedName}</p>
            <p className="studio-on-behalf-card__note">{t('publisherLocked')}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <fieldset className="studio-on-behalf studio-update-publisher" disabled={disabled}>
      <legend className="studio-on-behalf__legend">{t('publisherLegend')}</legend>
      {compactOnBehalfOnly ? (
        hasSelectedCreator && !pickerOpen ? null : !pickerOpen ? (
          <button
            type="button"
            className="studio-on-behalf__choice"
            disabled={disabled}
            aria-expanded={false}
            onClick={openPicker}
          >
            {t('publisherChoose')}
          </button>
        ) : null
      ) : (
        <div className="studio-on-behalf__choices" role="radiogroup" aria-label={t('publisherLegend')}>
          {choices.map((choice) => {
            const selected = values.publisher === choice;
            const label =
              choice === 'self'
                ? t('publisherSelf')
                : choice === 'inigo'
                  ? t('publisherInigo')
                  : t('publisherCreator');
            return (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`studio-on-behalf__choice${
                  selected ? ' studio-on-behalf__choice--selected' : ''
                }`}
                disabled={disabled}
                onClick={() => selectChoice(choice)}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {hasSelectedCreator && !pickerOpen ? (
        <div className="studio-on-behalf-card">
          <GuidedSessionInstructorAvatar name={selectedName} photoUrl={values.publisherAvatarUrl} />
          <div className="studio-on-behalf-card__copy">
            <p className="studio-on-behalf-card__name">{selectedName}</p>
          </div>
          <button
            type="button"
            className="studio-on-behalf-card__change"
            disabled={disabled}
            onClick={openPicker}
          >
            {t('publisherChange')}
          </button>
        </div>
      ) : null}

      {searchEnabled ? (
        <div className="studio-on-behalf-picker">
          <label className="studio-form__field" htmlFor={`${listId}-search`}>
            <span className="studio-form__legend">{t('publisherChoose')}</span>
            <input
              id={`${listId}-search`}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${listId}-list`}
              autoComplete="off"
              placeholder={t('publisherSearchPlaceholder')}
              value={query}
              disabled={disabled}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {loading ? <p className="studio-form__field-lede">{t('publisherSearchLoading')}</p> : null}
          {error ? (
            <p className="studio-form__error" role="alert">
              {error === 'on_behalf_forbidden' ? t('errorOnBehalfForbidden') : error}{' '}
              <button type="button" className="studio-on-behalf-card__change" onClick={retry}>
                {t('publisherSearchRetry')}
              </button>
            </p>
          ) : null}
          {!loading && !error && results.length === 0 ? (
            <p className="studio-form__field-lede">{t('publisherSearchEmpty')}</p>
          ) : null}
          {results.length > 0 ? (
            <ul id={`${listId}-list`} className="studio-on-behalf-picker__list" role="listbox">
              {results.map((option) => {
                const name = publisherName(option, fallbackName);
                return (
                  <li key={option.userId}>
                    <button
                      type="button"
                      className="studio-on-behalf-picker__option"
                      role="option"
                      aria-selected={values.publisherUserId === option.userId}
                      onClick={() => selectCreator(option)}
                    >
                      <GuidedSessionInstructorAvatar name={name} photoUrl={option.avatarUrl} />
                      <span className="studio-on-behalf-picker__copy">
                        <span className="studio-on-behalf-picker__name">{name}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}
