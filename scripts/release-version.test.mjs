import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { releaseVersion } from './release-version.mjs';

test('counts main landings once, reproduces old releases and resets on a new line', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'engine-versions-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgSign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim();
  const commit = (line) => {
    if (line) writeFileSync(join(cwd, 'RELEASE_LINE'), line + '\n');
    git('add', '.');
    git('commit', '-qm', 'change', '--allow-empty');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'main');
  commit();
  const first = commit('0.1');
  assert.equal(releaseVersion(cwd), '0.1.0');
  git('switch', '-qc', 'feature');
  commit();
  commit();
  git('switch', '-q', 'main');
  git('merge', '-q', '--no-ff', 'feature', '-m', 'feature');
  assert.equal(releaseVersion(cwd), '0.1.1');
  commit('0.2');
  assert.equal(releaseVersion(cwd), '0.2.0');
  commit('1.0');
  assert.equal(releaseVersion(cwd), '1.0.0');
  commit('0.1');
  assert.throws(() => releaseVersion(cwd), /increase/);
  commit('01.2');
  assert.throws(() => releaseVersion(cwd), /major.minor/);
  git('switch', '-q', '--detach', first);
  assert.equal(releaseVersion(cwd), '0.1.0');
});
