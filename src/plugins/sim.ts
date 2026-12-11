import type { SimPlugin } from '../sim/plugin';
import { coreSimPlugin } from './core/sim';

/** The simulation halves of all Plugins, in registration order. Add new Plugins here. */
export const simPlugins: SimPlugin[] = [coreSimPlugin];
