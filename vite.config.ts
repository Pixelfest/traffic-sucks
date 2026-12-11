import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// SharedArrayBuffer only exists on a cross-origin isolated page (see docs/adr/0002).
// Production sends the same headers from deploy/nginx.conf.
const crossOriginIsolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [preact({ prerender: { enabled: false } })],
  server: { headers: crossOriginIsolation },
  preview: { headers: crossOriginIsolation },
  worker: { format: 'es' },
  // Three.js alone is most of the main chunk; split it once there are several screens.
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { environment: 'node' },
});
