import { useTranslation } from '../i18n';
import { starsFor, type Goal } from '../scenarios/catalogue';
import { formatClock } from './App';

/** No test: free play. Running: the crossing is locked. Done: the result stands until the next change. */
export type TestState = 'off' | 'running' | 'done';

export interface GoalPanelProps {
  /** The puzzle's catalogue id, for its name and task. */
  id: string;
  goal: Goal;
  cars: number;
  arrivals: number;
  /** When the last car arrived in this Attempt, seconds; undefined while cars are still on their way. */
  finishedAt?: number;
  test: TestState;
  /** Simulated seconds a test may take before it ends without every car through. */
  testLimit: number;
  /** The test ended at its limit with cars still on their way. */
  timedOut: boolean;
  onStartTest(): void;
  onStopTest(): void;
}

/**
 * The puzzle's task, the times for each number of stars, the test button and, once every car is
 * through, the result.
 */
export function GoalPanel(props: GoalPanelProps) {
  const { id, goal, cars, arrivals, finishedAt, test, testLimit, timedOut } = props;
  const t = useTranslation();
  const earned = finishedAt === undefined ? (timedOut ? 0 : undefined) : starsFor(goal, finishedAt);
  const rows = [
    { count: 3, seconds: goal.stars.three },
    { count: 2, seconds: goal.stars.two },
    { count: 1, seconds: goal.stars.one },
  ];
  return (
    <section class="panel goal" aria-label={t(`puzzles.${id}.name`)}>
      <h2>{t(`puzzles.${id}.name`)}</h2>
      <p>{t(`puzzles.${id}.task`, { cars })}</p>
      <ul class="targets">
        {rows.map(({ count, seconds }) => (
          <li key={count} class={earned === count ? 'earned' : undefined}>
            <Stars count={count} />
            <span>{t('goal.within', { time: formatClock(seconds) })}</span>
          </li>
        ))}
      </ul>
      {test === 'running' ? (
        <button type="button" class="test running" onClick={props.onStopTest}>
          {t('goal.stopTest')}
        </button>
      ) : (
        <button type="button" class="test" onClick={props.onStartTest}>
          {test === 'done' ? t('goal.testAgain') : t('goal.startTest')}
        </button>
      )}
      {test === 'running' && <p class="hint">{t('goal.locked')}</p>}
      {test === 'off' && <p class="hint">{t('goal.testHint')}</p>}
      {earned === undefined ? (
        <p class="progress">{t('goal.progress', { arrivals, cars })}</p>
      ) : (
        <p class="result" aria-live="polite">
          <Stars count={earned} />{' '}
          {finishedAt === undefined
            ? t('goal.timedOut', { time: formatClock(testLimit) })
            : t('goal.finished', { cars, time: formatClock(finishedAt) })}
          {earned < 3 && <span class="tip">{t('goal.tryAgain')}</span>}
        </p>
      )}
    </section>
  );
}

function Stars({ count }: { count: number }) {
  const t = useTranslation();
  return (
    <span class="stars" role="img" aria-label={t('goal.stars', { count })}>
      {'★'.repeat(count)}
      <span class="empty">{'★'.repeat(3 - count)}</span>
    </span>
  );
}
