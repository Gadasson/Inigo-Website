'use client';

import Link from 'next/link';

type FilterOption<T extends string> = {
  id: T;
  label: string;
  count: number;
};

type Props<T extends string> = {
  createHref: string;
  createLabel: string;
  filters: readonly FilterOption<T>[];
  activeFilter: T;
  onFilter: (filter: T) => void;
  filterAriaLabel: string;
};

export default function CreatorListToolbar<T extends string>({
  createHref,
  createLabel,
  filters,
  activeFilter,
  onFilter,
  filterAriaLabel,
}: Props<T>) {
  return (
    <div className="studio-creator-list__toolbar">
      <div className="studio-session-filters" role="tablist" aria-label={filterAriaLabel}>
        {filters.map((option) => {
          const isActive = activeFilter === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`studio-session-filters__btn${
                isActive ? ' studio-session-filters__btn--active' : ''
              }`}
              onClick={() => onFilter(option.id)}
            >
              {option.label}
              {option.count > 0 ? (
                <span className="studio-session-filters__count">{option.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      <Link href={createHref} className="studio-form__submit studio-creator-list__create">
        {createLabel}
      </Link>
    </div>
  );
}
