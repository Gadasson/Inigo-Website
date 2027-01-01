'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  DISCOVERY_LIBRARY_FORMATS, DISCOVERY_LIBRARY_PERIODS, fetchDailyDiscoveryGuidedOptions,
  type DailyDiscoveryLanguage, type DailyDiscoveryProblem, type DiscoveryLibraryFormat,
} from '@/lib/api/studioDailyDiscovery';
import {
  isLibraryTimer, LIBRARY_ACTIONS, LIBRARY_LANGUAGES, LIBRARY_TEXT_LIMITS, libraryTextLength, type LibraryDraft,
} from '@/lib/studio/dailyDiscoveryLibrary';
import DailyDiscoveryGuidedPicker from './DailyDiscoveryGuidedPicker';

export function LibraryProblems({ problems, id }: { problems: DailyDiscoveryProblem[]; id?: string }) {
  const t = useTranslations('dailyDiscovery.library');
  const dd = useTranslations('dailyDiscovery');
  if (!problems.length) return null;
  return (
    <ul id={id} className="studio-form__error studio-dd-library-problems">
      {problems.map(({ code }, index) => {
        const key = `problems.${code}`;
        const legacyKey = `problem.${code}`;
        return <li key={index}>{t.has(key) ? t(key) : dd.has(legacyKey) ? dd(legacyKey) : t('problems.unknown')}</li>;
      })}
    </ul>
  );
}

function LibraryText({
  label, value, onChange, limit, problems = [], multiline, direction, description, language,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: number;
  problems?: DailyDiscoveryProblem[];
  multiline?: boolean;
  direction?: 'ltr' | 'auto';
  description?: string;
  language?: DailyDiscoveryLanguage;
}) {
  const id = useId();
  const t = useTranslations('dailyDiscovery.library');
  const props = {
    id,
    value,
    dir: direction ?? (language === 'he' ? 'rtl' : language === 'en' ? 'ltr' : undefined),
    lang: language,
    'aria-invalid': problems.length > 0 || undefined,
    'aria-describedby': `${id}-hint${problems.length ? ` ${id}-errors` : ''}`,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return (
    <div className="studio-form__field">
      <label htmlFor={id}>{label}</label>
      {multiline ? <textarea {...props} rows={5} /> : <input {...props} />}
      <small id={`${id}-hint`}>
        {description && <>{description} </>}
        {t('count', { count: libraryTextLength(value.trim()), limit })}
      </small>
      <LibraryProblems id={`${id}-errors`} problems={problems} />
    </div>
  );
}

function GuidedField({
  language, selected, disabled, onChange, problems,
}: {
  language: DailyDiscoveryLanguage;
  selected: string;
  disabled: boolean;
  onChange: (id: string) => void;
  problems: DailyDiscoveryProblem[];
}) {
  const t = useTranslations('dailyDiscovery.library');
  const id = useId();
  const { getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{ id: string; title: string }>();
  const [lookup, setLookup] = useState<{ id: string; title?: string }>();
  const pickedTitle = picked?.id === selected ? picked.title : undefined;
  useEffect(() => {
    if (!selected || pickedTitle !== undefined) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { results } = await fetchDailyDiscoveryGuidedOptions(
          { language, q: selected }, await getIdToken(), controller.signal,
        );
        if (!controller.signal.aborted) {
          const match = results.find((item) => item.session_id === selected && item.language === language);
          setLookup({ id: selected, title: match?.title });
        }
      } catch {
        if (!controller.signal.aborted) setLookup({ id: selected });
      }
    })();
    return () => controller.abort();
  }, [getIdToken, language, pickedTitle, selected]);

  const selectionLabel = !selected ? t('guidedMissing')
    : pickedTitle ?? (lookup?.id === selected
      ? lookup.title || t('guidedSelected') : t('guidedLoading'));
  return (
    <fieldset className="studio-dd-copy">
      <legend>{t('guidedSession')}</legend>
      <p className="studio-dd-state-card__meta" aria-live="polite">
        {selectionLabel}
      </p>
      {!disabled && (
        <>
          <div className="studio-dd-actions">
            <button type="button" className="studio-form-page__secondary" aria-expanded={open}
              aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
              {open ? t('closePicker') : t('chooseGuided')}
            </button>
            {selected && <button type="button" className="studio-form-page__secondary"
              onClick={() => onChange('')}>{t('clearGuided')}</button>}
          </div>
          {open && <div id={id}>
            <DailyDiscoveryGuidedPicker
              language={language}
              selectedSessionId={selected}
              onSelect={(option) => {
                if (option.language !== language || !option.is_playable) return;
                setPicked({ id: option.session_id, title: option.title });
                onChange(option.session_id);
              }}
            />
          </div>}
        </>
      )}
      <LibraryProblems problems={problems} />
    </fieldset>
  );
}

export default function DailyDiscoveryLibraryFields({
  draft, onChange, disabled, problems,
}: {
  draft: LibraryDraft;
  onChange: (next: LibraryDraft) => void;
  disabled: boolean;
  problems: DailyDiscoveryProblem[];
}) {
  const t = useTranslations('dailyDiscovery.library');
  const dd = useTranslations('dailyDiscovery');
  const id = useId();
  const field = (path: string) => problems.filter((problem) => problem.field === path);
  const target = (language: DailyDiscoveryLanguage) =>
    problems.filter((problem) => problem.field?.startsWith(`translations.${language}.action.target`));
  const sharedTarget = draft.action === 'guided' ? [] : LIBRARY_LANGUAGES.flatMap(target);
  const updateCopy = (language: DailyDiscoveryLanguage, key: keyof LibraryDraft['translations']['he'], value: string) =>
    onChange({ ...draft, translations: { ...draft.translations, [language]: { ...draft.translations[language], [key]: value } } });

  return (
    <fieldset className="studio-dd-library-fields" disabled={disabled}>
      <div className="studio-dd-state-card">
        <h2>{t('metadata')}</h2>
        <LibraryText label={t('label')} value={draft.label} direction="auto" limit={LIBRARY_TEXT_LIMITS.label}
          problems={field('label')} onChange={(label) => onChange({ ...draft, label })} />
        <div className="studio-dq-filters">
          <LibraryText label={t('category')} value={draft.category} direction="ltr" limit={LIBRARY_TEXT_LIMITS.category}
            description={t('categoryHint')} problems={field('category')} onChange={(category) => onChange({ ...draft, category })} />
          <div className="studio-form__field">
            <label htmlFor={`${id}-format`}>{t('content_format')}</label>
            <select id={`${id}-format`} value={draft.format}
              aria-invalid={field('format').length > 0 || undefined}
              aria-describedby={field('format').length ? `${id}-format-errors` : undefined}
              onChange={(event) => onChange({ ...draft, format: event.target.value as DiscoveryLibraryFormat | '' })}>
              <option value="">{t('chooseFormat')}</option>
              {DISCOVERY_LIBRARY_FORMATS.map((format) => <option key={format} value={format}>{t(`formats.${format}`)}</option>)}
            </select>
            <LibraryProblems id={`${id}-format-errors`} problems={field('format')} />
          </div>
        </div>
        <fieldset className="studio-dd-copy" aria-describedby={field('eligible_periods').length ? `${id}-period-errors` : undefined}>
          <legend>{t('eligiblePeriods')}</legend>
          <div className="studio-dd-actions">
            {DISCOVERY_LIBRARY_PERIODS.map((period) => (
              <label className="studio-dd-filter" key={period}>
                <input type="checkbox" checked={draft.eligible_periods.includes(period)}
                  onChange={(event) => {
                    const periods = new Set(draft.eligible_periods);
                    if (event.target.checked) periods.add(period);
                    else periods.delete(period);
                    onChange({ ...draft, eligible_periods: DISCOVERY_LIBRARY_PERIODS.filter((item) => periods.has(item)) });
                  }} />
                <span>{t(`periods.${period}`)}</span>
              </label>
            ))}
          </div>
          <LibraryProblems id={`${id}-period-errors`} problems={field('eligible_periods')} />
        </fieldset>
        <LibraryText label={t('editorialReference')} value={draft.editorial_reference} direction="auto"
          limit={LIBRARY_TEXT_LIMITS.editorial_reference} problems={field('editorial_reference')}
          onChange={(editorial_reference) => onChange({ ...draft, editorial_reference })} multiline />
      </div>

      <div className="studio-dd-state-card">
        <h2>{t('action')}</h2>
        <div className="studio-dq-filters">
          <div className="studio-form__field">
            <label htmlFor={`${id}-action`}>{t('actionShared')}</label>
            <select id={`${id}-action`} value={draft.action}
              aria-invalid={field('translations').length > 0 || undefined}
              aria-describedby={field('translations').length ? `${id}-action-errors` : undefined}
              onChange={(event) => onChange({ ...draft, action: event.target.value as LibraryDraft['action'] })}>
              {draft.action === 'mismatch' && <option value="mismatch" disabled>{t('actions.mismatch')}</option>}
              {LIBRARY_ACTIONS.map((action) => <option key={action} value={action}>{t(`actions.${action}`)}</option>)}
            </select>
            <LibraryProblems id={`${id}-action-errors`} problems={field('translations')} />
          </div>
          {isLibraryTimer(draft.action) && <div className="studio-form__field">
            <label htmlFor={`${id}-timer`}>{t('timerMinutes')}</label>
            <input id={`${id}-timer`} type="number" min={1} max={180} step={1} dir="ltr" value={draft.minutes}
              aria-invalid={field('timer').length > 0 || undefined}
              aria-describedby={field('timer').length ? `${id}-timer-errors` : undefined}
              onChange={(event) => onChange({ ...draft, minutes: event.target.value })} />
            <LibraryProblems id={`${id}-timer-errors`} problems={field('timer')} />
          </div>}
        </div>
        <LibraryProblems problems={sharedTarget} />
      </div>

      <div className="studio-dd-day__previews studio-dd-library-grid">
        {LIBRARY_LANGUAGES.map((language) => {
          const copy = draft.translations[language];
          const path = `translations.${language}`;
          return (
            <fieldset key={language} className="studio-dq-translation">
              <legend>{dd(`language.${language}`)}</legend>
              <div className="studio-dd-library-fields">
                <LibraryText language={language} label={t('headline')} value={copy.headline} limit={LIBRARY_TEXT_LIMITS.headline}
                  problems={field(`${path}.headline`)} onChange={(value) => updateCopy(language, 'headline', value)} />
                <LibraryText language={language} label={t('body')} value={copy.body} limit={LIBRARY_TEXT_LIMITS.body}
                  problems={field(`${path}.body`)} onChange={(value) => updateCopy(language, 'body', value)} multiline />
                {draft.action !== 'none' && <LibraryText language={language} label={t('actionLabel')} value={copy.actionLabel}
                  limit={LIBRARY_TEXT_LIMITS.actionLabel} problems={field(`${path}.action.label`)}
                  onChange={(value) => updateCopy(language, 'actionLabel', value)} />}
              </div>
              {draft.action === 'guided' && <GuidedField language={language} selected={copy.guidedId} disabled={disabled}
                problems={target(language)} onChange={(value) => updateCopy(language, 'guidedId', value)} />}
            </fieldset>
          );
        })}
      </div>
    </fieldset>
  );
}
