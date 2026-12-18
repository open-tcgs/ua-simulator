import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ui = fileURLToPath(new URL('../', import.meta.url));
const source = (object) => execFileSync('git', ['show', object], { cwd: ui });
const requested = process.argv[2] && resolve(process.argv[2]);
if (!requested || !requested.endsWith('.tgz')) throw new Error('Pass a new absolute or relative .tgz output path');
const out = join(realpathSync(dirname(requested)), basename(requested));
const cleaned = join(realpathSync(ui), 'dist-lib');
const physicalCleaned = existsSync(cleaned) ? realpathSync(cleaned) : cleaned;
for (const directory of new Set([cleaned, physicalCleaned])) {
  const position = relative(directory, out);
  if (!isAbsolute(position) && position !== '..' && !position.startsWith('..' + sep)) {
    throw new Error('Choose a .tgz output path outside the cleaned dist-lib directory');
  }
}
if (existsSync(out)) throw new Error('Output archive already exists: ' + out);
const git = (...args) => execFileSync('git', args, { cwd: ui, encoding: 'utf8' }).trim();
const uiSourceCommit = git('rev-parse', 'HEAD');
const requireExactSource = () => {
  if (git('rev-parse', 'HEAD') !== uiSourceCommit || git('status', '--porcelain', '--', '.')) {
    throw new Error('Pack a clean, unchanged UI commit');
  }
};
requireExactSource();
const node = (...args) => execFileSync(process.execPath, args, { cwd: ui, stdio: 'inherit' });

const temp = resolve(tmpdir());
const stage = mkdtempSync(join(temp, 'open-tcgs-ui-pack-'));
const stageEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const archiveGit = (...args) => execFileSync('git', args, { cwd: stage, env: stageEnv });

try {
  const output = join(stage, 'dist-lib');
  node('node_modules/vite/bin/vite.js', 'build', '--config', 'vite.package.config.ts', '--outDir', output);
  node('node_modules/typescript/bin/tsc', '-p', 'tsconfig.package.json', '--outDir', join(output, 'types'));
  requireExactSource();
  const tracked = JSON.parse(source(uiSourceCommit + ':ui/package.json').toString('utf8'));
  const { name, private: unpublished, version, type, license, exports, engines, dependencies, peerDependencies } = tracked;
  const manifest = { name, private: unpublished, version: version + '-preview.' + uiSourceCommit.slice(0, 12), type, license, exports, engines, dependencies, peerDependencies, uiSourceCommit };
  writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const name of ['README.md', 'LICENSE']) {
    writeFileSync(join(stage, name), source(uiSourceCommit + ':ui/' + name));
  }
  const expected = [exports['.'].import, exports['.'].types, exports['./layout.css']];
  for (const file of expected) {
    if (typeof file !== 'string' || !file.startsWith('./dist-lib/')) {
      throw new Error('Invalid renderer export target: ' + file);
    }
    const target = resolve(stage, file);
    const location = relative(output, target);
    if (isAbsolute(location) || location === '..' || location.startsWith('..' + sep)) {
      throw new Error('Renderer export escapes build outputs: ' + file);
    }
    const stat = statSync(target, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) throw new Error('Missing or empty renderer export: ' + file);
  }
  archiveGit('init', '--quiet');
  archiveGit('-c', 'core.autocrlf=false', '-c', 'core.filemode=false', 'add', '--', 'package.json', 'dist-lib', 'README.md', 'LICENSE');
  const tree = archiveGit('write-tree').toString('utf8').trim();
  const tar = archiveGit('archive', '--format=tar', '--prefix=package/', '--mtime=2000-01-01T00:00:00Z', tree);
  const archive = gzipSync(tar, { level: 9 });
  requireExactSource();
  writeFileSync(out, archive, { flag: 'wx' });
  console.log(JSON.stringify({ uiSourceCommit, archive: basename(out), sha256: createHash('sha256').update(archive).digest('hex') }));
} finally {
  if (dirname(stage) === temp && basename(stage).startsWith('open-tcgs-ui-pack-')) {
    rmSync(stage, { recursive: true, force: true });
  }
}
