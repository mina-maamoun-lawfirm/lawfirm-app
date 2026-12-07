import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'fs';
const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));
// `vite build --mode client` builds the clients' phone app (client.html → dist-client); the default build is the office app
export default defineConfig(({ mode }) => {
  const client = mode === 'client';
  return {
    base: './',
    plugins: [preact()],
    define: { __APP_VERSION__: JSON.stringify(client ? pkg.clientVersion : pkg.version) },
    build: client
      ? { outDir: 'dist-client', chunkSizeWarningLimit: 4000, target: 'es2020', rollupOptions: { input: 'client.html' } }
      : { outDir: 'dist', chunkSizeWarningLimit: 4000, target: 'es2020' },
    test: { environment: 'node', exclude: ['**/node_modules/**', 'test/rules/**'] },
  };
});
