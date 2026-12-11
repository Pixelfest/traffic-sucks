import type { RenderPlugin } from '../render/plugin';
import { coreRenderPlugin } from './core/render';

/** The render halves of all Plugins, in registration order. Add new Plugins here. */
export const renderPlugins: RenderPlugin[] = [coreRenderPlugin];
