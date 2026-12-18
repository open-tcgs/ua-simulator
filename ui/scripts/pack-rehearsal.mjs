import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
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
const temp = realpathSync(tmpdir());
const repoRoot = realpathSync(git('rev-parse', '--show-toplevel'));
const checkoutLocation = relative(repoRoot, temp);
if (!isAbsolute(checkoutLocation) && checkoutLocation !== '..' && !checkoutLocation.startsWith('..' + sep)) {
  throw new Error('Set the temporary directory outside the source checkout before packing');
}
const stage = mkdtempSync(join(temp, 'open-tcgs-ui-pack-'));
const stageEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const packDir = join(stage, 'package');
const snapshot = join(stage, 'snapshot');
const dependencyLink = join(snapshot, 'node_modules');
let dependenciesLinked = false;
const archiveGit = (...args) => execFileSync('git', args, { cwd: packDir, env: stageEnv });

function outputFiles(directory, prefix) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = prefix + '/' + entry.name;
    if (entry.isDirectory()) return outputFiles(join(directory, entry.name), relativePath);
    if (!entry.isFile()) throw new Error('Unexpected generated archive entry: ' + relativePath);
    return [relativePath];
  });
}

try {
  mkdirSync(snapshot);
  mkdirSync(packDir);
  const sourceTar = execFileSync('git', ['archive', '--format=tar', uiSourceCommit + ':ui'], {
    cwd: repoRoot, maxBuffer: 32 * 1024 * 1024,
  });
  execFileSync('tar', ['-xf', '-', '-C', snapshot], { input: sourceTar });
  // Reuse the installed frozen dependencies, not any live project source or config.
  symlinkSync(join(ui, 'node_modules'), dependencyLink, process.platform === 'win32' ? 'junction' : 'dir');
  dependenciesLinked = true;
  const node = (...args) => execFileSync(process.execPath, args, { cwd: snapshot, stdio: 'inherit' });
  const output = join(packDir, 'dist-lib');
  node('node_modules/vite/bin/vite.js', 'build', '--config', 'vite.package.config.ts', '--outDir', output);
  node('node_modules/typescript/bin/tsc', '-p', 'tsconfig.package.json', '--outDir', join(output, 'types'));
  requireExactSource();
  const tracked = JSON.parse(source(uiSourceCommit + ':ui/package.json').toString('utf8'));
  const { name, private: unpublished, version, type, license, exports, engines, dependencies, peerDependencies } = tracked;
  const manifest = { name, private: unpublished, version: version + '-preview.' + uiSourceCommit.slice(0, 12), type, license, exports, engines, dependencies, peerDependencies, uiSourceCommit };
  writeFileSync(join(packDir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const name of ['README.md', 'LICENSE']) {
    writeFileSync(join(packDir, name), source(uiSourceCommit + ':ui/' + name));
  }
  const expected = [exports['.'].import, exports['.'].types, exports['./layout.css']];
  for (const file of expected) {
    if (typeof file !== 'string' || !file.startsWith('./dist-lib/')) {
      throw new Error('Invalid renderer export target: ' + file);
    }
    const target = resolve(packDir, file);
    const location = relative(output, target);
    if (isAbsolute(location) || location === '..' || location.startsWith('..' + sep)) {
      throw new Error('Renderer export escapes build outputs: ' + file);
    }
    const stat = statSync(target, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) throw new Error('Missing or empty renderer export: ' + file);
  }
  archiveGit('init', '--quiet');
  const manifestFiles = ['package.json', 'README.md', 'LICENSE', ...outputFiles(output, 'dist-lib')].sort();
  archiveGit('-c', 'core.autocrlf=false', '-c', 'core.filemode=false', 'add', '--force', '--', ...manifestFiles);
  const tree = archiveGit('write-tree').toString('utf8').trim();
  const archivedFiles = archiveGit('ls-tree', '-r', '-z', '--name-only', tree).toString('utf8').split('\0').filter(Boolean).sort();
  if (archivedFiles.join('\0') !== manifestFiles.join('\0')) throw new Error('Archive tree does not match the generated file manifest');
  const tar = archiveGit('archive', '--format=tar', '--prefix=package/', '--mtime=2000-01-01T00:00:00Z', tree);
  const archive = gzipSync(tar, { level: 9 });
  requireExactSource();
  writeFileSync(out, archive, { flag: 'wx' });
  console.log(JSON.stringify({ uiSourceCommit, archive: basename(out), sha256: createHash('sha256').update(archive).digest('hex') }));
} finally {
  if (dependenciesLinked) unlinkSync(dependencyLink);
  if (dirname(stage) === temp && basename(stage).startsWith('open-tcgs-ui-pack-')) {
    rmSync(stage, { recursive: true, force: true });
  }
}
