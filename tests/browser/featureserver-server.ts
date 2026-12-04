import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const TOOLS = path.join(process.cwd(), 'tools', 'featureserver');
const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');

export interface FeatureServer {
  /** Address of Layer 0, the form the app's street source setting takes. */
  layerUrl: string;
  stop(): Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function answers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Builds the fixture street layer in a fresh folder and serves it on a free loopback port. */
export async function startFeatureServer(
  opts: { extraArgs?: string[] } = {},
): Promise<FeatureServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flm-featureserver-'));
  const gpkg = path.join(dir, 'fixture.gpkg');
  const cleanUp = () => fs.rmSync(dir, { recursive: true, force: true });
  const build = spawnSync(PYTHON, ['-I', path.join(TOOLS, 'make_fixture.py'), gpkg], {
    encoding: 'utf8',
  });
  if (build.status !== 0) {
    cleanUp();
    throw Error(`fixture build failed: ${build.stderr || build.error?.message}`);
  }

  const port = await freePort();
  let stderr = '';
  const proc: ChildProcess = spawn(
    PYTHON,
    [
      '-I',
      path.join(TOOLS, 'gpkg_featureserver.py'),
      gpkg,
      '--port',
      String(port),
      '--quiet',
      ...(opts.extraArgs ?? []),
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  proc.stderr?.on('data', (chunk) => {
    stderr += chunk;
  });
  let exited = false;
  const exitPromise = new Promise<void>((resolve) => {
    proc.on('exit', () => {
      exited = true;
      resolve();
    });
  });

  const layerUrl = `http://127.0.0.1:${port}/arcgis/rest/services/fixture/FeatureServer/0`;
  const stop = async () => {
    if (!exited) {
      proc.kill();
      await exitPromise;
    }
    cleanUp();
  };

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (exited) {
      cleanUp();
      throw Error(`feature server exited early: ${stderr}`);
    }
    // Only query requests count toward --fail-on-request, so this metadata probe is safe.
    if (await answers(`${layerUrl}?f=json`)) return { layerUrl, stop };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await stop();
  throw Error(`feature server did not start: ${stderr}`);
}
