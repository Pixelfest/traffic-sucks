import { useTranslation } from '../i18n';
import type { RoundaboutIntervention } from '../sim/interventions';
import {
  CYCLE_FACILITIES,
  formatCode,
  RING_TYPES,
  validate,
  type Compass,
  type CycleFacility,
  type RingType,
  type RoundaboutLayout,
} from '../sim/roundabout';

/** One arm of the selected Intersection, as the roundabout options show it. */
export interface RoundaboutArm {
  /** The node at the arm's far end, as the Scenario names it. */
  far: string;
  compass: Compass;
  /** Its colour on the ring around the Intersection, as a translation key and as a number. */
  colour: string;
  hex: number;
  /** The street's own Lanes towards the Intersection and away from it, 1 or 2; 0 on a one-way street. */
  streetIn: number;
  streetOut: number;
}

export interface RoundaboutOptionsProps {
  arms: RoundaboutArm[];
  value: RoundaboutIntervention;
  /** Why it was not built though the rules allow it, as a translation key. */
  notice?: string;
  /** Called with every change; `valid` says whether the game can build it. */
  onChange(value: RoundaboutIntervention, valid: boolean): void;
}

/**
 * The roundabout an Intersection starts with: each arm with the street's own Lanes in and out. A
 * single-lane ring where every street has one lane each way, else a two-lane ring with a cycle track.
 */
export function defaultRoundabout(node: string, arms: RoundaboutArm[]): RoundaboutIntervention {
  const multilane = arms.some((a) => a.streetIn > 1 || a.streetOut > 1);
  return {
    type: 'roundabout',
    node,
    ring: multilane ? 'D' : 'S',
    cycle: multilane ? 'C2' : 'C0',
    arms: Object.fromEntries(arms.map((a) => [a.far, streetLanes(a)])),
  };
}

/** An arm with its street's own Lanes in and out. */
function streetLanes(arm: RoundaboutArm): { lanesIn: number; lanesOut: number } {
  return { lanesIn: arm.streetIn, lanesOut: arm.streetOut };
}

/** The layout of a roundabout Intervention, by compass point, as the catalogue codes it. */
export function layoutOf(value: RoundaboutIntervention, arms: RoundaboutArm[]): RoundaboutLayout {
  return {
    ring: value.ring,
    cycle: value.cycle,
    arms: Object.fromEntries(arms.map((a) => [a.compass, value.arms[a.far] ?? { lanesIn: 1, lanesOut: 1 }])),
  };
}

/**
 * A new ring type with the arms and cycle track changed to suit it: one lane each on a single-lane
 * ring; coming from one, the streets' own Lanes; on a turbo two-lane entries, and two-lane exits on
 * opposite arms if none has them.
 */
function withRing(
  value: RoundaboutIntervention,
  ring: RingType,
  arms: RoundaboutArm[],
): RoundaboutIntervention {
  const next = { ...value, ring, arms: { ...value.arms } };
  for (const a of arms) {
    const current = value.arms[a.far] ?? { lanesIn: 1, lanesOut: 1 };
    if (ring === 'S')
      next.arms[a.far] = { lanesIn: Math.min(1, a.streetIn), lanesOut: Math.min(1, a.streetOut) };
    else if (value.ring === 'S') next.arms[a.far] = streetLanes(a);
    if (ring === 'T')
      next.arms[a.far] = {
        lanesIn: a.streetIn ? 2 : 0,
        lanesOut: next.arms[a.far].lanesOut ?? current.lanesOut,
      };
  }
  if (ring === 'T' && !arms.some((a) => next.arms[a.far].lanesOut === 2)) {
    // Two-lane exits where the main road leaves: the first arm with an exit and the one across from it.
    const first = arms.findIndex((a) => a.streetOut > 0);
    const across = arms.findIndex((a) => a.streetOut > 0 && opposite(a.compass) === arms[first].compass);
    for (const k of [first, across])
      if (k !== -1) next.arms[arms[k].far] = { lanesIn: arms[k].streetIn ? 2 : 0, lanesOut: 2 };
  }
  if (ring !== 'S' && (value.cycle === 'C0' || value.cycle === 'C1')) next.cycle = 'C2';
  return next;
}

const opposite = (c: Compass): Compass => ({ N: 'S', S: 'N', E: 'W', W: 'E' })[c] as Compass;

/** The options of a roundabout: ring type, lanes per arm, cycle track; with a drawing and its code. */
export function RoundaboutOptions({ arms, value, notice, onChange }: RoundaboutOptionsProps) {
  const t = useTranslation();
  const layout = layoutOf(value, arms);
  const problems = validate(layout);
  const errors = problems.filter((p) => !p.warning);
  const change = (next: RoundaboutIntervention) =>
    onChange(
      next,
      validate(layoutOf(next, arms)).every((p) => p.warning),
    );
  const setLanes = (far: string, side: 'lanesIn' | 'lanesOut', lanes: number) =>
    change({ ...value, arms: { ...value.arms, [far]: { ...value.arms[far], [side]: lanes } } });

  return (
    <div class="roundabout">
      <div class="preview">
        <RoundaboutPreview layout={layout} arms={arms} />
        <code class="code" title={t('roundabout.codeHint')}>
          {formatCode(layout)}
        </code>
      </div>

      {notice && (
        <ul class="problems" aria-live="polite">
          <li class="error">{t(notice)}</li>
        </ul>
      )}

      <h3>{t('roundabout.ring')}</h3>
      <div class="cards" role="radiogroup" aria-label={t('roundabout.ring')}>
        {RING_TYPES.map((ring) => (
          <button
            type="button"
            role="radio"
            key={ring}
            aria-checked={value.ring === ring}
            onClick={() => change(withRing(value, ring, arms))}
          >
            <strong>{t(`roundabout.rings.${ring}.name`)}</strong>
            <span>{t(`roundabout.rings.${ring}.about`)}</span>
          </button>
        ))}
      </div>

      <h3>{t('roundabout.arms')}</h3>
      <table class="arms">
        <thead>
          <tr>
            <th />
            <th>{t('roundabout.in')}</th>
            <th>{t('roundabout.out')}</th>
          </tr>
        </thead>
        <tbody>
          {arms.map((arm) => {
            const lanes = value.arms[arm.far] ?? { lanesIn: 1, lanesOut: 1 };
            const wrong = errors.some((p) => p.arm === arm.compass);
            return (
              <tr key={arm.far} class={wrong ? 'wrong' : undefined}>
                <th scope="row">
                  <span class="swatch" style={{ background: `#${arm.hex.toString(16).padStart(6, '0')}` }} />
                  {t(`intersection.colour.${arm.colour}`)}{' '}
                  <span class="lanes">{t(`roundabout.compass.${arm.compass}`)}</span>
                </th>
                {(['lanesIn', 'lanesOut'] as const).map((side) => (
                  <td key={side}>
                    {(side === 'lanesIn' ? arm.streetIn : arm.streetOut) === 0 ? (
                      <span class="none" title={t('roundabout.oneWayArm')}>
                        –
                      </span>
                    ) : (
                      <div class="pair" role="group" aria-label={t(`roundabout.${side}`)}>
                        {[1, 2].map((n) => (
                          <button
                            type="button"
                            key={n}
                            aria-pressed={lanes[side] === n}
                            disabled={
                              (value.ring === 'S' && n === 2) ||
                              (value.ring === 'T' && side === 'lanesIn' && n === 1)
                            }
                            onClick={() => setLanes(arm.far, side, n)}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {value.ring === 'S' && <p class="hint">{t('roundabout.singleLaneHint')}</p>}
      {value.ring === 'T' && <p class="hint">{t('roundabout.turboHint')}</p>}

      <h3>{t('roundabout.cycle')}</h3>
      <div class="choices" role="radiogroup" aria-label={t('roundabout.cycle')}>
        {CYCLE_FACILITIES.map((cycle: CycleFacility) => (
          <button
            type="button"
            role="radio"
            key={cycle}
            aria-checked={value.cycle === cycle}
            disabled={cycle === 'C1' && value.ring !== 'S'}
            onClick={() => change({ ...value, cycle })}
          >
            <strong>{t(`roundabout.cycles.${cycle}.name`)}</strong>
            <span>{t(`roundabout.cycles.${cycle}.about`)}</span>
          </button>
        ))}
      </div>
      <p class="hint">{t('roundabout.cycleDrawnOnly')}</p>

      {problems.length > 0 && (
        <ul class="problems" aria-live="polite">
          {problems.map((p) => (
            <li key={`${p.rule}${p.arm ?? ''}`} class={p.warning ? 'warning' : 'error'}>
              <strong>{p.rule}</strong>{' '}
              {t(`roundabout.problems.${p.rule}`, {
                arm: p.arm ? t(`roundabout.compass.${p.arm}`) : '',
              })}
            </li>
          ))}
          {errors.length > 0 && <li class="error">{t('roundabout.notApplied')}</li>}
        </ul>
      )}
    </div>
  );
}

const SIZE = 120;
const C = SIZE / 2;
const ANGLE: Record<Compass, number> = { E: 0, N: 90, W: 180, S: 270 };

/** A small top-down drawing of the roundabout, north up. */
function RoundaboutPreview({ layout, arms }: { layout: RoundaboutLayout; arms: RoundaboutArm[] }) {
  const lane = 5;
  const island = layout.ring === 'S' ? 14 : 13;
  const ringLanes = layout.ring === 'S' ? 1 : 2;
  const outer = island + ringLanes * lane;
  const cycle = outer + 9;
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden="true">
      <rect width={SIZE} height={SIZE} rx="10" fill="#cfe6c8" />
      {layout.cycle !== 'C0' && layout.cycle !== 'C1' && (
        <circle cx={C} cy={C} r={cycle} fill="none" stroke="#b8614a" stroke-width="3" />
      )}
      {arms.map((arm) => {
        const lanes = layout.arms[arm.compass]!;
        // Drawn as the east arm, then turned: the entry is on the right of a driver heading in, north of the line.
        return (
          <g key={arm.far} transform={`rotate(${-ANGLE[arm.compass]} ${C} ${C})`}>
            <rect
              x={C}
              y={C - lanes.lanesIn * lane}
              width={C}
              height={(lanes.lanesIn + lanes.lanesOut) * lane}
              fill="#6f7480"
            />
            {lanes.lanesIn > 0 && lanes.lanesOut > 0 && (
              <line x1={C + outer + 3} y1={C} x2={SIZE} y2={C} stroke="#f4f1e8" stroke-width="1.2" />
            )}
            {lanes.lanesIn === 2 && <Dash y={C - lane} from={C + outer + 3} />}
            {lanes.lanesOut === 2 && <Dash y={C + lane} from={C + outer + 3} />}
            <circle cx={SIZE - 6} cy={C} r="3.5" fill={`#${arm.hex.toString(16).padStart(6, '0')}`} />
          </g>
        );
      })}
      <circle cx={C} cy={C} r={outer} fill="#6f7480" />
      {layout.cycle === 'C1' && (
        <circle cx={C} cy={C} r={cycle} fill="none" stroke="#b8614a" stroke-width="3" />
      )}
      {ringLanes === 2 && (
        <circle
          cx={C}
          cy={C}
          r={island + lane}
          fill="none"
          stroke={layout.ring === 'T' ? '#d9d6cc' : '#f4f1e8'}
          stroke-width={layout.ring === 'T' ? 1.8 : 0.9}
          stroke-dasharray={layout.ring === 'T' ? undefined : '3 2.5'}
        />
      )}
      <circle cx={C} cy={C} r={island} fill="#86bf74" stroke="#d9d6cc" stroke-width="1.5" />
      <path
        d={`M ${C + 4} ${C - island - lane / 2 - 2} l -5 2 l 5 2`}
        fill="none"
        stroke="#f4f1e8"
        stroke-width="1"
      />
    </svg>
  );
}

function Dash({ y, from }: { y: number; from: number }) {
  return (
    <line x1={from} y1={y} x2={SIZE} y2={y} stroke="#f4f1e8" stroke-width="0.8" stroke-dasharray="3 2.5" />
  );
}
