'use client';

import { useTranslations } from 'next-intl';
import type {
  DailyDiscoveryLanguage,
  DailyDiscoveryProblem,
  DailyDiscoveryTarget,
  DailyDiscoveryTargetKind,
} from '@/lib/api/studioDailyDiscovery';
import {
  TIMER_PRACTICE_TYPES,
  minutesFromSeconds,
  secondsFromMinutes,
} from '@/lib/studio/dailyDiscoveryEditor';
import DailyDiscoveryGuidedPicker from './DailyDiscoveryGuidedPicker';

type Props = {
  language: DailyDiscoveryLanguage;
  value: DailyDiscoveryTarget;
  disabled?: boolean;
  problems?: DailyDiscoveryProblem[];
  onChange: (next: DailyDiscoveryTarget) => void;
};

export default function DailyDiscoveryTargetFields({
  language,
  value,
  disabled = false,
  problems = [],
  onChange,
}: Props) {
  const t = useTranslations('dailyDiscovery');
  const kind = (value.kind || '') as DailyDiscoveryTargetKind;
  const minutes = minutesFromSeconds(value.duration_seconds);

  return (
    <div className="studio-dd-target">
      <label className="studio-form__field">
        <span>{t('practicePicker')}</span>
        <select
          value={kind}
          disabled={disabled}
          onChange={(event) => {
            const nextKind = event.target.value as DailyDiscoveryTargetKind;
            if (nextKind === 'timer') {
              onChange({
                kind: 'timer',
                practice_type: value.practice_type || 'meditation',
                duration_seconds: value.duration_seconds ?? 180,
              });
              return;
            }
            if (nextKind === 'guided') {
              onChange({
                kind: 'guided',
                guided_session_id: value.guided_session_id || '',
              });
              return;
            }
            if (nextKind === 'gratitude') {
              onChange({ kind: 'gratitude' });
              return;
            }
            onChange({ kind: '' });
          }}
        >
          <option value="">{t('targetUnmapped')}</option>
          <option value="timer">{t('targetTimer')}</option>
          <option value="guided">{t('targetGuided')}</option>
          <option value="gratitude">{t('targetGratitude')}</option>
        </select>
      </label>

      {kind === 'timer' ? (
        <div className="studio-dd-target__timer">
          <label className="studio-form__field">
            <span>{t('timerType')}</span>
            <select
              value={value.practice_type || 'meditation'}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  kind: 'timer',
                  practice_type: event.target.value,
                  duration_seconds: value.duration_seconds ?? 180,
                })
              }
            >
              {TIMER_PRACTICE_TYPES.map((practice) => (
                <option key={practice} value={practice}>
                  {t(`timer.${practice}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="studio-form__field">
            <span>{t('timerMinutes')}</span>
            <input
              type="number"
              min={1}
              max={180}
              value={minutes}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  kind: 'timer',
                  practice_type: value.practice_type || 'meditation',
                  duration_seconds: secondsFromMinutes(Number(event.target.value) || 1),
                })
              }
            />
          </label>
        </div>
      ) : null}

      {kind === 'guided' ? (
        <div className="studio-dd-target__guided">
          {value.guided_session_id ? (
            <p className="studio-dd-target__selected">
              {t('selectedGuided')}: <code>{value.guided_session_id}</code>
              {!disabled ? (
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  onClick={() => onChange({ kind: 'guided', guided_session_id: '' })}
                >
                  {t('clearGuided')}
                </button>
              ) : null}
            </p>
          ) : null}
          <DailyDiscoveryGuidedPicker
            language={language}
            disabled={disabled}
            selectedSessionId={value.guided_session_id}
            onSelect={(option) =>
              onChange({
                kind: 'guided',
                guided_session_id: option.session_id,
              })
            }
          />
        </div>
      ) : null}

      {problems.length > 0 ? (
        <ul className="studio-dd-problems" role="alert">
          {problems.map((problem, index) => {
            const code = problem.code || 'unknown';
            const known = [
              'target_missing',
              'guided_not_found',
              'guided_not_playable',
              'guided_language_mismatch',
              'target_kind_invalid',
              'timer_type_unsupported',
              'timer_duration_invalid',
            ];
            const label = known.includes(code) ? t(`problem.${code}`) : code;
            return <li key={`${code}-${index}`}>{label}</li>;
          })}
        </ul>
      ) : null}
    </div>
  );
}
