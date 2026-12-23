'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  studioAiErrorMessageKey,
  studioAiUsageBlocksGeneration,
  type StudioAiFailureKind,
  type StudioAiPersonalUsage,
  type StudioAiUsage,
} from '@/lib/api/studioAi';
import type { DiscoveryDestinationStatus } from '@/lib/studio/editorialAssistLifecycle';
import type {
  EditorialAssistAction,
  EditorialAssistFieldSuggestion,
} from '@/lib/studio/editorialAssist';
import { translationTargetLanguage } from '@/lib/studio/editorialAssist';

export type StudioAssistantPanelStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'error';

export type StudioAssistantErrorKind = StudioAiFailureKind | null;

type ActionOption = {
  id: EditorialAssistAction;
  label: string;
};

type Props = {
  domain: 'daily_discovery' | 'daily_quotes';
  contentLanguage: string;
  contentEmpty: boolean;
  actions: ActionOption[];
  selectedAction: EditorialAssistAction;
  instruction: string;
  refinement: string;
  status: StudioAssistantPanelStatus;
  errorKind: StudioAssistantErrorKind;
  fields: EditorialAssistFieldSuggestion[];
  explanation: string | null;
  warnings?: string[];
  stale: boolean;
  canUndo: boolean;
  appliedNotice: boolean;
  duplicateQuotes?: string[];
  personalUsage?: StudioAiPersonalUsage | null;
  usage?: StudioAiUsage | null;
  originalSuggestion?: boolean;
  sourceFields?: EditorialAssistFieldSuggestion[];
  translation?: {
    sourceLanguage: 'he' | 'en';
    destinationLanguage: 'he' | 'en';
    destinationStatus: DiscoveryDestinationStatus;
    destinationWritable: boolean;
    destinationCanCreate: boolean;
    needsReplacementConfirm: boolean;
    replacementConfirmed: boolean;
    creatingDestination: boolean;
    destinationError: string | null;
    onConfirmReplacement: () => void;
    onCreateDestination: () => void;
  } | null;
  onActionChange: (action: EditorialAssistAction) => void;
  onInstructionChange: (value: string) => void;
  onRefinementChange: (value: string) => void;
  onGenerate: () => void;
  onToggleField: (id: string) => void;
  onApplyField: (id: string) => void;
  onApplySelected: () => void;
  onGenerateAnother: () => void;
  onDismissSuggestion: () => void;
  onUndo: () => void;
  onClose: () => void;
};

function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

const FOCUSABLE =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [href]';

export default function StudioAssistantPanel({
  domain,
  contentLanguage,
  contentEmpty,
  actions,
  selectedAction,
  instruction,
  refinement,
  status,
  errorKind,
  fields,
  explanation,
  warnings = [],
  stale,
  canUndo,
  appliedNotice,
  duplicateQuotes = [],
  personalUsage = null,
  usage = null,
  originalSuggestion = false,
  sourceFields = [],
  translation = null,
  onActionChange,
  onInstructionChange,
  onRefinementChange,
  onGenerate,
  onToggleField,
  onApplyField,
  onApplySelected,
  onGenerateAnother,
  onDismissSuggestion,
  onUndo,
  onClose,
}: Props) {
  const t = useTranslations('editorialAssist');
  const { locale } = useStudioLocale();
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [isMobile, setIsMobile] = useState(false);
  const dir = locale === 'he' ? 'rtl' : 'ltr';
  const contentDir = contentLanguage === 'he' || contentLanguage === 'iw' ? 'rtl' : 'ltr';
  const targetLanguage = translationTargetLanguage(contentLanguage);
  const selectedCount = fields.filter((field) => field.selected).length;
  const showSuggestion =
    status === 'success' && (fields.length > 0 || Boolean(explanation) || warnings.length > 0);
  const usageLabel =
    personalUsage == null
      ? null
      : t('usageRemaining', {
          remaining: personalUsage.dailyRemaining,
          used: personalUsage.dailyUsed,
          limit: personalUsage.dailyLimit,
        });
  const budget = usage?.budget ?? null;
  const generationBlocked = studioAiUsageBlocksGeneration(usage);
  const translationApplyBlocked =
    translation != null &&
    (!translation.destinationWritable ||
      (translation.needsReplacementConfirm && !translation.replacementConfirmed));
  const applyBlocked = stale || translationApplyBlocked;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 64rem)');
    const apply = () => setIsMobile(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    return () => {
      document.querySelector<HTMLButtonElement>('[data-studio-assist-entry]')?.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !isMobile) return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (node) => node.tabIndex !== -1,
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isMobile, onClose]);

  return (
    <aside
      ref={panelRef}
      className="studio-assist-panel"
      dir={dir}
      lang={locale}
      role={isMobile ? 'dialog' : 'complementary'}
      aria-modal={isMobile ? true : undefined}
      aria-labelledby={titleId}
    >
      <header className="studio-assist-panel__header">
        <div>
          <h2 id={titleId} className="studio-assist-panel__title">
            {t('name')}
          </h2>
          <p className="studio-assist-panel__lede">
            {contentEmpty ? t('ledeEmpty') : t('ledeExisting')}
          </p>
        </div>
        <div className="studio-assist-panel__header-actions">
          {isMobile ? (
            <button
              type="button"
              className="studio-assist-panel__close studio-assist-panel__back"
              onClick={onClose}
            >
              {t('back')}
            </button>
          ) : null}
          <button
            ref={closeRef}
            type="button"
            className="studio-assist-panel__close"
            onClick={onClose}
          >
            {t('close')}
          </button>
        </div>
      </header>

      <div className="studio-assist-panel__body">
        <p className="studio-assist-panel__advisory">{t('advisory')}</p>
        {domain === 'daily_quotes' ? (
          <p className="studio-assist-panel__advisory">{t('quotesAttribution')}</p>
        ) : null}
        {usageLabel ? <p className="studio-assist-panel__usage">{usageLabel}</p> : null}
        {budget ? (
          <p className="studio-assist-panel__usage">
            {t('budgetRemaining', {
              remaining: formatUsd(budget.remainingUsd),
              budget: formatUsd(budget.monthlyBudgetUsd),
            })}
            {budget.warning === 'budget_50' ? ` ${t('budgetWarning50')}` : null}
            {budget.warning === 'budget_80' ? ` ${t('budgetWarning80')}` : null}
            {usage?.monthlyBudgetReached ? ` ${t('budgetExhausted')}` : null}
          </p>
        ) : null}
        {usage?.organizationVisible && usage.organization ? (
          <p className="studio-assist-panel__usage">
            {t('organizationUsage', {
              requests: usage.organization.monthRequestCount ?? 0,
              successful: usage.organization.monthSuccessfulGenerations ?? 0,
              cost: formatUsd(usage.organization.monthEstimatedCostUsd ?? 0),
            })}
          </p>
        ) : null}
        {originalSuggestion ? (
          <p className="studio-assist-badge">{t('originalSuggestionBadge')}</p>
        ) : null}
        {translation ? (
          <div className="studio-assist-translation">
            <p className="studio-assist-panel__advisory">
              {t('translationDirection', {
                source: t(`languageName.${translation.sourceLanguage}`),
                destination: t(`languageName.${translation.destinationLanguage}`),
              })}
            </p>
            {translation.destinationStatus === 'unavailable' ? (
              <p className="studio-form__error">{t('destinationUnavailable')}</p>
            ) : null}
            {!translation.destinationWritable && translation.destinationCanCreate ? (
              <button
                type="button"
                className="studio-form-page__secondary"
                disabled={translation.creatingDestination}
                onClick={translation.onCreateDestination}
              >
                {translation.creatingDestination
                  ? t('destinationCreating')
                  : t(translation.destinationLanguage === 'en' ? 'createEnglishDraft' : 'createHebrewDraft')}
              </button>
            ) : null}
            {translation.destinationError ? (
              <p className="studio-form__error" role="alert">
                {translation.destinationError}
              </p>
            ) : null}
            {translation.needsReplacementConfirm && !translation.replacementConfirmed ? (
              <div className="studio-assist-confirm">
                <p>{t('replacementConfirmBody')}</p>
                <button type="button" className="studio-form-page__secondary" onClick={translation.onConfirmReplacement}>
                  {t('replacementConfirm')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <fieldset className="studio-assist-actions">
          <legend>{t('actionsLegend')}</legend>
          <div className="studio-assist-actions__list">
            {actions.map((action) => {
              const selected = action.id === selectedAction;
              const label =
                action.id === 'translate'
                  ? t(targetLanguage === 'en' ? 'actionTranslateToEnglish' : 'actionTranslateToHebrew')
                  : action.label;
              return (
                <button
                  key={action.id}
                  type="button"
                  className={`studio-assist-actions__item${selected ? ' studio-assist-actions__item--active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => onActionChange(action.id)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="studio-form__field">
          <span>{t('instructionLabel')}</span>
          <textarea
            rows={4}
            maxLength={2000}
            value={instruction}
            placeholder={t('instructionPlaceholder')}
            onChange={(event) => onInstructionChange(event.target.value)}
          />
        </label>
        <p className="studio-assist-panel__example">
          {domain === 'daily_quotes' ? t('quoteInstructionExample') : t('instructionExample')}
        </p>

        <button
          type="button"
          className="studio-form__submit studio-assist-panel__generate"
          disabled={status === 'loading' || generationBlocked || (personalUsage != null && personalUsage.dailyRemaining <= 0)}
          onClick={onGenerate}
        >
          {status === 'loading' ? t('generating') : t('generate')}
        </button>

        {status === 'loading' ? (
          <p className="studio-session-list__status" role="status" aria-live="polite">
            {t('loading')}
          </p>
        ) : null}

        {status === 'error' ? (
          <p className="studio-form__error" role="alert">
            {t(studioAiErrorMessageKey(errorKind))}
          </p>
        ) : null}

        {appliedNotice ? (
          <p className="studio-dd-notice" role="status">
            {t('appliedNotice')}
          </p>
        ) : null}

        {showSuggestion ? (
          <section className="studio-assist-suggestion" aria-live="polite">
            <h3 className="studio-assist-suggestion__title">{t('suggestionTitle')}</h3>
            {stale ? (
              <p className="studio-form__error" role="alert">
                {t('stale')}
              </p>
            ) : null}
            {explanation ? <p className="studio-assist-suggestion__explain">{explanation}</p> : null}
            {warnings.length > 0 ? (
              <ul className="studio-assist-warnings">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}

            <ul className="studio-assist-fields">
              {fields.map((field) => {
                const source = sourceFields.find((item) => item.id === field.id);
                const fieldDir = translation
                  ? translation.destinationLanguage === 'he'
                    ? 'rtl'
                    : 'ltr'
                  : contentDir;
                return (
                <li key={field.id} className="studio-assist-field">
                  <label className="studio-assist-field__select">
                    <input
                      type="checkbox"
                      checked={field.selected}
                      disabled={stale}
                      onChange={() => onToggleField(field.id)}
                    />
                    <span>{t(`field.${field.id}`)}</span>
                  </label>
                  <div
                    className={`studio-assist-field__compare${translation ? ' studio-assist-field__compare--translation' : ''}`}
                    dir={fieldDir}
                    lang={translation ? translation.destinationLanguage : contentLanguage}
                  >
                    {translation && source ? (
                      <div dir={translation.sourceLanguage === 'he' ? 'rtl' : 'ltr'} lang={translation.sourceLanguage}>
                        <p className="studio-assist-field__kicker">{t('sourceContent')}</p>
                        <p className="studio-assist-field__text">
                          {source.current.trim() ? source.current : t('emptyField')}
                        </p>
                      </div>
                    ) : null}
                    <div>
                      <p className="studio-assist-field__kicker">
                        {translation ? t('existingDestination') : t('current')}
                      </p>
                      <p className="studio-assist-field__text">
                        {field.current.trim() ? field.current : t('emptyField')}
                      </p>
                    </div>
                    <div>
                      <p className="studio-assist-field__kicker">
                        {translation ? t('proposedTranslation') : t('proposed')}
                      </p>
                      <p className="studio-assist-field__text">{field.suggested}</p>
                    </div>
                  </div>
                  {field.explanation ? (
                    <p className="studio-assist-field__explain">{field.explanation}</p>
                  ) : null}
                  <button
                    type="button"
                    className="studio-form-page__secondary"
                    disabled={applyBlocked}
                    onClick={() => onApplyField(field.id)}
                  >
                    {translation && domain === 'daily_discovery'
                      ? t(translation.destinationLanguage === 'en' ? 'applyTranslationEnglish' : 'applyTranslationHebrew')
                      : t('applyField')}
                  </button>
                </li>
                );
              })}
            </ul>

            {domain === 'daily_quotes' && duplicateQuotes.length > 0 ? (
              <div className="studio-assist-duplicates">
                <p>{t('duplicateHint')}</p>
                <ul>
                  {duplicateQuotes.slice(0, 5).map((quote) => (
                    <li key={quote}>{quote}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <label className="studio-form__field">
              <span>{t('refinementLabel')}</span>
              <textarea
                rows={2}
                maxLength={2000}
                value={refinement}
                placeholder={t('refinementPlaceholder')}
                onChange={(event) => onRefinementChange(event.target.value)}
              />
            </label>

            <div className="studio-assist-suggestion__actions">
              <button
                type="button"
                className="studio-form__submit"
                disabled={applyBlocked || selectedCount === 0}
                onClick={onApplySelected}
              >
                {translation && domain === 'daily_discovery'
                  ? t(translation.destinationLanguage === 'en' ? 'applyTranslationEnglish' : 'applyTranslationHebrew')
                  : translation
                    ? t('applyQuoteTranslation')
                    : t('applySelected')}
              </button>
              <button
                type="button"
                className="studio-form-page__secondary"
                disabled={generationBlocked}
                onClick={onGenerateAnother}
              >
                {t('generateAnother')}
              </button>
              <button
                type="button"
                className="studio-form-page__secondary"
                onClick={onDismissSuggestion}
              >
                {t('dismiss')}
              </button>
              <button
                type="button"
                className="studio-form-page__secondary"
                disabled={!canUndo}
                onClick={onUndo}
              >
                {t('undo')}
              </button>
            </div>
          </section>
        ) : null}

        {canUndo && !showSuggestion ? (
          <button type="button" className="studio-form-page__secondary" onClick={onUndo}>
            {t('undo')}
          </button>
        ) : null}
      </div>
    </aside>
  );
}
