import { useTranslation } from '../i18n';
import { starsFor, type Goal } from '../scenarios/catalogue';
import { formatClock } from './App';

export interface GoalPanelProps {
  /** The puzzle's catalogue id, for its name and task. */
  id: string;
  goal: Goal;
  cars: number;
  arrivals: number;
  /** When the last car arrived in this Attempt, seconds; undefined while cars are still on their way. */
  finishedAt?: number;
}

/** The puzzle's task, the times for each number of stars and, once every car is through, the result. */
export function GoalPanel({ id, goal, cars, arrivals, finishedAt }: GoalPanelProps) {
  const t = useTranslation();
  const earned = finishedAt === undefined ? undefined : starsFor(goal, finishedAt);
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
      {finishedAt === undefined ? (
        <p class="progress">{t('goal.progress', { arrivals, cars })}</p>
      ) : (
        <p class="result" aria-live="polite">
          <Stars count={earned!} /> {t('goal.finished', { cars, time: formatClock(finishedAt) })}
          {earned! < 3 && <span class="tip">{t('goal.tryAgain')}</span>}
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
