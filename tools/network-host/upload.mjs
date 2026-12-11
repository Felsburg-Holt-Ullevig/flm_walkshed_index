// Credentials arrive through stdin, stay in memory, and are never logged.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stdin } from 'node:process';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const input = await new Promise((resolve) => {
  let value = '';
  const finish = () => {
    stdin.removeListener('data', onData);
    if (stdin.isTTY) stdin.setRawMode(false);
    stdin.pause();
    resolve(value);
  };
  const onData = (chunk) => {
    value += chunk;
    if (value.includes('\n') || value.includes('\r')) finish();
  };
  if (stdin.isTTY) stdin.setRawMode(true);
  console.log('Ready for upload JSON on stdin (input is hidden).');
  stdin.setEncoding('utf8');
  stdin.on('data', onData);
  stdin.once('end', finish);
  stdin.resume();
});
const { url, key, directory } = JSON.parse(input);
if (!url.startsWith('https://') || !key || !directory)
  throw Error('Expected HTTPS URL, upload key and release directory');
const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
console.log(JSON.stringify({ release: manifest.release, configured: true }));
async function post(path, body) {
  const bytes = JSON.stringify(body);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(`${url}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: bytes,
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      console.log(JSON.stringify({ attempt: attempt + 1, error: error.message }));
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}
const inventory = manifest.objects ?? manifest.tiles;
const names = [...Object.keys(inventory), 'manifest.json'];
let batch = [];
let size = 0;
let sent = 0;
let inflight = [];
async function flush() {
  if (!batch.length) return;
  const objects = batch;
  const transfer = post('/admin/import', { objects }).then(() => {
    sent += objects.length;
    if (sent % 200 < objects.length || sent === names.length)
      console.log(JSON.stringify({ uploaded: sent, total: names.length }));
  });
  inflight.push(transfer);
  batch = [];
  size = 0;
  if (inflight.length === 4) {
    await Promise.all(inflight);
    inflight = [];
  }
}
for (const name of names) {
  const value = await readFile(join(directory, name), 'utf8');
  const sha256 = hash(value);
  if (name !== 'manifest.json' && sha256 !== inventory[name].sha256)
    throw Error(`Local checksum mismatch: ${name}`);
  const object = { key: `${manifest.release}/${name}`, value, sha256 };
  const objectSize = Buffer.byteLength(JSON.stringify(object));
  if (size + objectSize > 14000000 || batch.length === 24) await flush();
  batch.push(object);
  size += objectSize;
}
await flush();
await Promise.all(inflight);
console.log(
  JSON.stringify(
    await post('/admin/activate', {
      release: manifest.release,
      manifestSha256: hash(JSON.stringify(manifest)),
    }),
  ),
);
