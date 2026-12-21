'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { TaxonomyOption } from '@/lib/studio/guidedSessionTaxonomy';
import { localizeLibraryTopicLabel } from '@/lib/studio/guidedSessionTaxonomyLabels';

type Props = {
  topics: readonly TaxonomyOption[];
  selected: readonly string[];
  disabled?: boolean;
  onToggle: (code: string) => void;
};

export default function GuidedSessionLibraryTopicsField({
  topics,
  selected,
  disabled = false,
  onToggle,
}: Props) {
  const locale = useLocale();
  const tf = useTranslations('fields');
  const selectedSet = new Set(selected);
  const labelId = 'library-topics-label';
  const helperId = 'library-topics-helper';

  if (topics.length === 0) {
    return null;
  }

  return (
    <div className="studio-form__field studio-form__field--library-topics">
      <div className="studio-form__label-row">
        <span id={labelId} className="studio-form__legend">
          {tf('libraryTopics')}
        </span>
      </div>
      <p id={helperId} className="studio-form__field-lede">
        {tf('libraryTopicsHelper')}
      </p>
      <div
        id="library-topics"
        className="studio-library-topics"
        role="group"
        aria-labelledby={labelId}
        aria-describedby={helperId}
      >
        {topics.map((topic) => {
          const isSelected = selectedSet.has(topic.code);
          return (
            <button
              key={topic.code}
              type="button"
              className={`studio-library-topics__chip${
                isSelected ? ' studio-library-topics__chip--selected' : ''
              }`}
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onToggle(topic.code)}
            >
              {localizeLibraryTopicLabel(
                topic.code,
                topic.label,
                locale,
                topic.translationKey,
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
