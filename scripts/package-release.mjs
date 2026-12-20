import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { releaseVersion } from './release-version.mjs';

// Run from a verified checkout. Nothing under the checkout is rewritten.
const out = process.argv[2];
if (!out) throw new Error('Pass a new release directory');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const engineCommit = git('rev-parse', 'HEAD');
if (
  git(
    'status',
    '--porcelain',
    '--',
    'src',
    'vendor',
    'package.json',
    'tsconfig.json',
    'RELEASE_LINE',
    'LICENSE',
    'docs/ENGINE_DIGEST.md',
    'capabilities/ENGINE_CAPABILITIES.json',
    'scripts/generate-capabilities.ts',
  )
)
  throw new Error('Refusing to package modified engine inputs');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const { type, main, types, exports: api, engines, dependencies, license } = read('package.json');
const adapter = read('vendor/immer-compat/package.json');
if (
  dependencies.immer !== 'file:vendor/immer-compat' ||
  adapter.dependencies['immer-runtime'] !== 'npm:immer@' + adapter.version
)
  throw new Error('Review the Immer adapter before shipping');
// A plain consumer must resolve the same Immer API as the producer of
// boardgame.io drafts. The source app overrides both with its shared adapter.
const board = read('node_modules/boardgame.io/package.json');
if (board.dependencies.immer !== '^9.0.5')
  throw new Error('Review boardgame.io draft compatibility');
dependencies['boardgame.io'] = board.version;
dependencies.immer = board.dependencies.immer;
const version = releaseVersion();
mkdirSync(out);
cpSync('dist', join(out, 'dist'), { recursive: true });
cpSync('LICENSE', join(out, 'LICENSE'));
for (const item of [
  'src',
  'vendor',
  'package.json',
  'tsconfig.json',
  'docs/ENGINE_DIGEST.md',
  'capabilities/ENGINE_CAPABILITIES.json',
  'scripts/generate-capabilities.ts',
])
  cpSync(item, join(out, 'source', item), { recursive: true });
writeFileSync(
  join(out, 'package.json'),
  JSON.stringify(
    {
      name: '@open-tcgs/engine',
      version,
      engineCommit,
      license,
      type,
      main,
      types,
      exports: api,
      engines,
      dependencies,
      files: ['dist', 'source', 'LICENSE'],
      repository: { type: 'git', url: 'https://github.com/open-tcgs/ua-simulator.git' },
      publishConfig: { registry: 'https://npm.pkg.github.com', access: 'restricted' },
    },
    null,
    2,
  ) + '\n',
);
console.log(version);
