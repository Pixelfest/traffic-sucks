import { useState } from 'preact/hooks';
import { useTranslation } from '../i18n';

export interface SimStats {
  time: number;
  vehicles: number;
  arrivals: number;
}

export interface AppProps {
  stats: SimStats;
  fps: number;
  error?: string;
  /** The open map's catalogue id, and every map the player can open. */
  mapId: string;
  maps: string[];
  onMap(id: string): void;
  onTimeScale(timeScale: number): void;
  onRestart(): void;
  /** A puzzle test is running at its own speed: play, speed and restart wait until it ends. */
  locked?: boolean;
  onTurn(direction: 1 | -1): void;
}

const SPEEDS = [1, 2, 4, 8];

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function App({
  stats,
  fps,
  error,
  mapId,
  maps,
  onMap,
  onTimeScale,
  onRestart,
  onTurn,
  locked = false,
}: AppProps) {
  const t = useTranslation();
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);

  const apply = (nextPaused: boolean, nextSpeed: number) => {
    setPaused(nextPaused);
    setSpeed(nextSpeed);
    onTimeScale(nextPaused ? 0 : nextSpeed);
  };

  if (error) return <div class="error-panel">{error}</div>;

  return (
    <>
      <header class="panel stats">
        <h1>{t('app.title')}</h1>
        <label class="map">
          <span>{t('hud.map')}</span>
          <select value={mapId} onChange={(event) => onMap((event.target as HTMLSelectElement).value)}>
            {maps.map((id) => (
              <option key={id} value={id}>
                {t(`puzzles.${id}.name`)}
              </option>
            ))}
          </select>
        </label>
        <dl>
          <dt>{t('hud.clock')}</dt>
          <dd>{formatClock(stats.time)}</dd>
          <dt>{t('hud.vehicles')}</dt>
          <dd>{stats.vehicles}</dd>
          <dt>{t('hud.arrived')}</dt>
          <dd>{stats.arrivals}</dd>
          <dt>{t('hud.fps')}</dt>
          <dd>{Math.round(fps)}</dd>
        </dl>
      </header>
      <nav class="panel controls">
        <button type="button" disabled={locked} onClick={() => apply(!paused, speed)}>
          {paused ? t('hud.play') : t('hud.pause')}
        </button>
        {SPEEDS.map((factor) => (
          <button
            type="button"
            key={factor}
            aria-pressed={!locked && !paused && speed === factor}
            disabled={locked}
            onClick={() => apply(false, factor)}
          >
            {t('hud.speed', { factor })}
          </button>
        ))}
        <button type="button" disabled={locked} onClick={onRestart}>
          {t('hud.restart')}
        </button>
        <button type="button" aria-label={t('hud.turnLeft')} onClick={() => onTurn(-1)}>
          ⟲
        </button>
        <button type="button" aria-label={t('hud.turnRight')} onClick={() => onTurn(1)}>
          ⟳
        </button>
      </nav>
    </>
  );
}
