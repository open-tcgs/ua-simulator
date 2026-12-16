import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const tarball = resolve(process.argv[2]);
for (const adapter of [false, true]) {
  const cwd = mkdtempSync(join(tmpdir(), 'engine-consumer-'));
  try {
    const manifest = { private: true, dependencies: { '@open-tcgs/engine': 'file:' + tarball } };
    if (adapter) {
      cpSync('vendor/immer-compat', join(cwd, 'adapter'), { recursive: true });
      manifest.dependencies.immer = 'file:adapter';
      manifest.resolutions = { immer: 'file:adapter' };
    }
    const file = join(cwd, 'package.json');
    writeFileSync(file, JSON.stringify(manifest));
    execFileSync('yarn', ['install', '--ignore-scripts', '--non-interactive'], {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const host = createRequire(file);
    const engine = createRequire(host.resolve('@open-tcgs/engine'));
    const board = createRequire(engine.resolve('boardgame.io/core'));
    const { produce } = board('immer');
    assert.equal(produce, engine('immer').produce);
    const game = host('@open-tcgs/engine').createGame({});
    const plugin = game.plugins.find((p) => p.name === 'flatRaidUndo');
    const G = {
      playerId: '0',
      stage: 'main',
      pendingAbilities: [],
      triggerBuffer: [],
      postResolutionAction: {},
      playerField: {
        hand: [{ gameCardId: 'raid', type: 'character', raidTargets: ['Base'] }],
        removal: [],
        frontLine: [],
      },
    };
    const api = plugin.api({
      G,
      ctx: { phase: 'play', currentPlayer: '0' },
      data: {},
      playerID: '0',
    });
    const result = produce(G, (draft) => {
      draft.postResolutionAction = undefined;
      api.resumePlay(draft, '0', 'raid', 'frontLine', (state) => {
        state.playerField.frontLine.push(state.playerField.hand.pop());
      });
    });
    assert.ok(api.hasCandidate());
    assert.equal(result.playerField.frontLine[0].gameCardId, 'raid');
    console.log(
      'Verified installed Raid resume with',
      adapter ? 'app adapter' : 'default dependencies',
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}
