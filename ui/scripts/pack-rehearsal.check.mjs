import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./pack-rehearsal.mjs', import.meta.url));
const buildDir = fileURLToPath(new URL('../dist-lib/', import.meta.url));

function expectRefused(path, error) {
  const result = spawnSync(process.execPath, [script, path], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, error);
  assert.doesNotMatch(result.stdout, /vite .*building/i);
}

test('refuses to rebuild over an existing archive before starting Vite', () => {
  const path = join(tmpdir(), 'open-tcgs-ui-pack-check-' + randomUUID() + '.tgz');
  writeFileSync(path, 'canary', { flag: 'wx' });
  try {
    expectRefused(path, /Output archive already exists/);
    assert.equal(readFileSync(path, 'utf8'), 'canary');
  } finally {
    rmSync(path, { force: true });
  }
});

test('rejects new and existing archives in the cleaned build directory', () => {
  mkdirSync(buildDir, { recursive: true });
  const path = join(buildDir, 'open-tcgs-ui-pack-check-' + randomUUID() + '.tgz');
  try {
    expectRefused(path, /outside the cleaned dist-lib directory/);
    assert.equal(existsSync(path), false);
    writeFileSync(path, 'canary', { flag: 'wx' });
    expectRefused(path, /outside the cleaned dist-lib directory/);
    assert.equal(readFileSync(path, 'utf8'), 'canary');
  } finally {
    rmSync(path, { force: true });
  }
});
