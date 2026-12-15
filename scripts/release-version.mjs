import { execFileSync } from 'node:child_process';

// Count only commits landing on main. Replaying a build of the same commit
// must select the same version even after newer releases have shipped.
export function releaseVersion(cwd = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  if (git('rev-parse', '--is-shallow-repository') !== 'false')
    throw new Error('Release numbering requires full Git history');
  const line = git('show', 'HEAD:RELEASE_LINE');
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(line))
    throw new Error('Expected a major.minor release line');
  const [start, previous] = git(
    'log',
    '--first-parent',
    '-2',
    '--format=%H',
    '--',
    'RELEASE_LINE',
  ).split('\n');
  if (previous) {
    const prior = git('show', previous + ':RELEASE_LINE')
      .split('.')
      .map(Number);
    const [major, minor] = line.split('.').map(Number);
    if (major < prior[0] || (major === prior[0] && minor <= prior[1]))
      throw new Error('Release line must increase');
  }
  return line + '.' + git('rev-list', '--first-parent', '--count', start + '..HEAD');
}
