import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin, type UserConfig } from 'vite';

// GITHUB_SHA is set by GitHub Actions; local builds are labeled 'local'.
const commit = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);
const defaultPrototypeNetworkUrl =
  'https://services1.arcgis.com/bH0ZyWM4JffCJ4P5/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0';
const networkPort = 8086;
const networkName = 'local_pedestrian_network';
const networkUrl = `http://127.0.0.1:${networkPort}/arcgis/rest/services/${networkName}/FeatureServer/0`;

function localPedestrianNetwork(file: string, python: string): Plugin {
  return {
    name: 'local-pedestrian-network',
    configureServer({ httpServer, config }) {
      httpServer?.once('listening', () => {
        const child = spawn(
          python,
          [
            '-I',
            resolve('tools/featureserver/gpkg_featureserver.py'),
            resolve(file),
            '--port',
            String(networkPort),
            '--service-name',
            networkName,
            '--quiet',
          ],
          { stdio: 'inherit', windowsHide: true },
        );
        httpServer.once('close', () => child.kill());
        child.once('error', (error) =>
          config.logger.error(`Local pedestrian network: ${error.message}`),
        );
        child.once('exit', (code) => {
          if (code) config.logger.error(`Local pedestrian network stopped (exit ${code}).`);
        });
      });
    },
  };
}

export default defineConfig(({ command, mode, isPreview }): UserConfig => {
  // Only production builds default to the public layer. `pnpm build:browser-test` builds in
  // another mode, so the browser tests use stubbed or local sources instead of the live service.
  const publicSource =
    process.env.FLM_PUBLIC_NETWORK_URL ||
    (command === 'build' && mode === 'production' ? defaultPrototypeNetworkUrl : null);
  if (publicSource) {
    const address = new URL(publicSource);
    if (
      address.protocol !== 'https:' ||
      address.username ||
      address.password ||
      address.search ||
      address.hash ||
      !/\/FeatureServer\/\d+$/.test(address.pathname)
    ) {
      throw new Error(
        'FLM_PUBLIC_NETWORK_URL must be a public HTTPS FeatureServer layer URL without credentials or query parameters.',
      );
    }
  }
  const env = loadEnv(mode, process.cwd(), 'FLM_LOCAL_NETWORK_');
  const file = command === 'serve' && !isPreview ? env.FLM_LOCAL_NETWORK_GPKG : undefined;
  return {
    plugins: [
      react(),
      ...(file
        ? [
            localPedestrianNetwork(
              file,
              env.FLM_LOCAL_NETWORK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
            ),
          ]
        : []),
      {
        name: 'local-synthetic-package',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use(async (request, response, next) => {
            const match = request.url?.match(
              /\/__network-fixture__\/(manifest|nodes|segments|arcs|inventory)\.json$/,
            );
            if (!match) return next();
            try {
              const bytes = await readFile(
                resolve(
                  'data/generated/prototype/network-packages/synthetic-f01-task52-20261104-e',
                  `${match[1]}.json`,
                ),
              );
              response.setHeader('Content-Type', 'application/json');
              response.end(bytes);
            } catch {
              response.statusCode = 404;
              response.end('Synthetic package unavailable');
            }
          });
        },
      },
    ],
    // Relative asset paths work at a domain root or in any subdirectory.
    // Set BASE_PATH only for a host that requires an absolute base.
    base: process.env.BASE_PATH ?? './',
    define: {
      __APP_COMMIT__: JSON.stringify(commit),
      __LOCAL_WALKSHED_SOURCE__: JSON.stringify(file ? networkUrl : null),
      __PUBLIC_WALKSHED_SOURCE__: JSON.stringify(publicSource),
    },
    optimizeDeps: {
      // Scan worker imports up front so first use cannot reload an active dev session.
      entries: ['index.html', 'src/workers/walkshed.ts', 'src/workers/reachability.ts'],
      // Pre-bundling MapLibre 6.20.0 crashes during label placement.
      exclude: ['maplibre-gl'],
    },
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    build: {
      sourcemap: false,
      rolldownOptions: {
        output: {
          // The map engine's worker ships as .mjs. Some static hosts do not serve that extension
          // with a JavaScript type, which module workers require, so it is emitted as .js.
          assetFileNames: (asset) =>
            asset.names.some((name) => name.endsWith('.mjs'))
              ? 'assets/[name]-[hash].js'
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});
