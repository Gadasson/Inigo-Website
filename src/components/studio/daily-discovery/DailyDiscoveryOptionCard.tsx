'use client';

import { useTranslations } from 'next-intl';
import type {
  DailyDiscoveryLanguage,
  DailyDiscoveryProblem,
  DailyDiscoveryTarget,
} from '@/lib/api/studioDailyDiscovery';
import type { DailyDiscoveryOptionDraft } from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryTargetFields from './DailyDiscoveryTargetFields';

type Props = {
  option: DailyDiscoveryOptionDraft;
  language: DailyDiscoveryLanguage;
  disabled: boolean;
  problems: DailyDiscoveryProblem[];
  onChange: (patch: Partial<DailyDiscoveryOptionDraft>) => void;
};

export default function DailyDiscoveryOptionCard({
  option,
  language,
  disabled,
  problems,
  onChange,
}: Props) {
  const t = useTranslations('dailyDiscovery');

  return (
    <section className="studio-dd-option">
      <h2 className="studio-dd-option__title">
        {t('optionHeading', { position: option.position })}
      </h2>
      <div className="studio-dd-option__body">
        <div className="studio-dd-option__user">
          <p className="studio-dd-option__section-label">{t('optionUserSees')}</p>
          <label className="studio-form__field">
            <span>{t('optionLabel')}</span>
            <input
              value={option.label}
              disabled={disabled}
              onChange={(event) => onChange({ label: event.target.value })}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('optionDescription')}</span>
            <input
              value={option.description}
              disabled={disabled}
              onChange={(event) => onChange({ description: event.target.value })}
            />
          </label>
        </div>
        <div className="studio-dd-option__practice">
          <p className="studio-dd-option__section-label">{t('optionPracticeOpens')}</p>
          <label className="studio-form__field">
            <span>{t('optionHint')}</span>
            <input
              value={option.target_hint}
              disabled={disabled}
              onChange={(event) => onChange({ target_hint: event.target.value })}
            />
          </label>
          <DailyDiscoveryTargetFields
            language={language}
            value={option.target}
            disabled={disabled}
            problems={problems}
            onChange={(target: DailyDiscoveryTarget) => onChange({ target })}
          />
        </div>
      </div>
    </section>
  );
}
