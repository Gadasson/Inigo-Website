'use client';

import { useTranslations } from 'next-intl';
import type { DailyDiscoveryVersion } from '@/lib/api/studioDailyDiscovery';

type Props = {
  version: DailyDiscoveryVersion | null | undefined;
  title?: string;
  emptyLabel?: string;
};

export default function DailyDiscoveryVersionPreview({ version, title, emptyLabel }: Props) {
  const t = useTranslations('dailyDiscovery');
  if (!version) {
    return (
      <div className="studio-dd-preview studio-dd-preview--empty">
        {title ? <h3 className="studio-dd-preview__heading">{title}</h3> : null}
        <p>{emptyLabel || t('previewEmpty')}</p>
      </div>
    );
  }

  return (
    <div className="studio-dd-preview">
      {title ? <h3 className="studio-dd-preview__heading">{title}</h3> : null}
      {version.title ? <p className="studio-dd-preview__title">{version.title}</p> : null}
      <p className="studio-dd-preview__message">{version.message || t('previewNoMessage')}</p>
      <p className="studio-dd-preview__question">{version.question || t('previewNoQuestion')}</p>
      <ol className="studio-dd-preview__options">
        {(version.options || []).map((option) => (
          <li key={option.option_id || option.position}>
            <strong>{option.label || t('optionUntitled', { position: option.position })}</strong>
            {option.description ? <span> — {option.description}</span> : null}
            <div className="studio-dd-preview__target">
              {option.target?.kind
                ? t(`targetSummary.${option.target.kind}`, {
                    practice: option.target.practice_type || '',
                    minutes:
                      option.target.duration_seconds != null
                        ? Math.round(option.target.duration_seconds / 60)
                        : 0,
                    session: option.target.guided_session_id || '',
                  })
                : t('targetUnmapped')}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
