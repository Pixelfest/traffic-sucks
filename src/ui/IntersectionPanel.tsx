import { useTranslation } from '../i18n';
import {
  TURN_LANE_LENGTH,
  type RoundaboutIntervention,
  type TurnLaneIntervention,
} from '../sim/interventions';
import { defaultRoundabout, type RoundaboutArm, RoundaboutOptions } from './RoundaboutOptions';

/** One approach to the selected Intersection, as the panel shows it. */
export interface Approach {
  /** The Road towards the Intersection, as the Scenario names it. */
  road: string;
  /** Its colour on the ring around the Intersection, by name and as a number. */
  colour: ApproachColour;
  hex: number;
  /** The way it comes from, as a unit vector on the map. */
  dirX: number;
  dirZ: number;
  /** Lanes without turn lanes. */
  lanes: number;
  /** The longest turn lane that fits; 0 when none does. */
  maxLength: number;
}

export interface IntersectionPanelProps {
  name: string;
  approaches: Approach[];
  /** The turn lanes now chosen, by Road; missing means none. */
  turnLanes: Map<string, TurnLaneIntervention>;
  onChange(road: string, left: 0 | 1, right: 0 | 1, length: number): void;
  /** The arms a roundabout here would have; a translation key instead when it cannot have one. */
  roundaboutArms: RoundaboutArm[] | string;
  /** The roundabout as the player is setting it up, if the Intersection is to be one. */
  roundabout?: RoundaboutIntervention;
  /** Why the last roundabout chosen was not built, as a translation key. */
  roundaboutNotice?: string;
  /** A roundabout chosen, changed (`valid` when the game can build it), or undefined for a crossing again. */
  onRoundabout(value: RoundaboutIntervention | undefined, valid: boolean): void;
  onClose(): void;
  /** A puzzle test is running: the crossing can be looked at but not changed. */
  locked?: boolean;
}

const LAYOUTS: { id: string; left: 0 | 1; right: 0 | 1 }[] = [
  { id: 'none', left: 0, right: 0 },
  { id: 'left', left: 1, right: 0 },
  { id: 'right', left: 0, right: 1 },
  { id: 'both', left: 1, right: 1 },
];
export const DEFAULT_TURN_LANE_LENGTH = 30;
/** The colours of the approaches, clockwise from north. */
export const APPROACH_COLOURS = ['red', 'green', 'blue', 'yellow', 'purple', 'orange'] as const;
export type ApproachColour = (typeof APPROACH_COLOURS)[number];

/** Lets the player choose turn lanes for each approach of an Intersection, as an Intervention. */
export function IntersectionPanel({
  name,
  approaches,
  turnLanes,
  onChange,
  roundaboutArms,
  roundabout,
  roundaboutNotice,
  onRoundabout,
  onClose,
  locked = false,
}: IntersectionPanelProps) {
  const t = useTranslation();
  const blocked = typeof roundaboutArms === 'string' ? roundaboutArms : undefined;
  return (
    <aside class="panel intersection" aria-label={t('intersection.title', { name })}>
      <header>
        <h2>{t('intersection.title', { name })}</h2>
        <button type="button" class="close" aria-label={t('intersection.close')} onClick={onClose}>
          ×
        </button>
      </header>
      {locked && <p class="hint locked">{t('goal.locked')}</p>}
      <fieldset class="options" disabled={locked}>
        <div class="kind" role="tablist" aria-label={t('intersection.kind')}>
          <button
            type="button"
            role="tab"
            aria-selected={!roundabout}
            onClick={() => roundabout && onRoundabout(undefined, true)}
          >
            <span aria-hidden="true">✚</span> {t('intersection.crossing')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={Boolean(roundabout)}
            disabled={Boolean(blocked)}
            title={blocked ? t(blocked) : undefined}
            onClick={() =>
              !roundabout &&
              typeof roundaboutArms !== 'string' &&
              onRoundabout(defaultRoundabout(name, roundaboutArms), true)
            }
          >
            <span aria-hidden="true">⟲</span> {t('intersection.roundabout')}
          </button>
        </div>
        {blocked && !roundabout && <p class="hint">{t(blocked)}</p>}
        {roundabout && typeof roundaboutArms !== 'string' && (
          <RoundaboutOptions
            arms={roundaboutArms}
            value={roundabout}
            notice={roundaboutNotice}
            onChange={onRoundabout}
          />
        )}
        {!roundabout && <h3 class="section">{t('intersection.turnLanes')}</h3>}
        {!roundabout &&
          approaches.map((approach) => {
            const chosen = turnLanes.get(approach.road);
            const left = chosen?.left ?? 0;
            const right = chosen?.right ?? 0;
            const length = Math.min(chosen?.length ?? DEFAULT_TURN_LANE_LENGTH, approach.maxLength);
            const fits = approach.maxLength >= TURN_LANE_LENGTH.min;
            return (
              <section key={approach.road}>
                <h3>
                  <span
                    class="swatch"
                    style={{ background: `#${approach.hex.toString(16).padStart(6, '0')}` }}
                  />
                  {t(`intersection.colour.${approach.colour}`)}{' '}
                  <span class="lanes">{t('intersection.lanes', { count: approach.lanes })}</span>
                </h3>
                <div class="layouts" role="group" aria-label={t('intersection.turnLanes')}>
                  {LAYOUTS.map((layout) => (
                    <button
                      type="button"
                      key={layout.id}
                      aria-pressed={layout.left === left && layout.right === right}
                      disabled={!fits && layout.id !== 'none'}
                      onClick={() => onChange(approach.road, layout.left, layout.right, length)}
                    >
                      {t(`intersection.layout.${layout.id}`)}
                    </button>
                  ))}
                </div>
                {left + right > 0 && (
                  <label class="length">
                    <span>{t('intersection.length', { metres: length })}</span>
                    <input
                      type="range"
                      min={TURN_LANE_LENGTH.min}
                      max={approach.maxLength}
                      step={5}
                      value={length}
                      onChange={(event) =>
                        onChange(approach.road, left, right, Number((event.target as HTMLInputElement).value))
                      }
                    />
                  </label>
                )}
              </section>
            );
          })}
      </fieldset>
    </aside>
  );
}
