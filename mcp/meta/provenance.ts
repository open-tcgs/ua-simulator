import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENGINE_ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

export interface EngineVersionInfo {
  gitSha: string | null;
  shortSha: string | null;
  dirty: boolean | null;
  changedFileCount: number | null;
  unavailableReason?: string;
}

export function resolveRootDir(rootDir?: string): string {
  return rootDir ? path.resolve(rootDir) : ENGINE_ROOT_DIR;
}

function runGit(rootDir: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function getEngineVersionInfo(rootDir: string = ENGINE_ROOT_DIR): EngineVersionInfo {
  // Git walks into parent repositories for unpacked sources. Worktrees and
  // submodules have a .git file instead of a directory.
  const hasGit = fs.existsSync(path.join(rootDir, '.git'));
  const gitSha = hasGit ? runGit(rootDir, ['rev-parse', 'HEAD']) : null;
  const statusOutput = hasGit ? runGit(rootDir, ['status', '--porcelain']) : null;

  if (!gitSha && statusOutput === null) {
    return {
      gitSha: null,
      shortSha: null,
      dirty: null,
      changedFileCount: null,
      unavailableReason: 'git metadata unavailable in this workspace',
    };
  }

  const changedLines = statusOutput
    ? statusOutput.split('\n').filter((line) => line.trim().length > 0)
    : [];

  return {
    gitSha,
    shortSha: gitSha ? gitSha.slice(0, 9) : null,
    dirty: statusOutput === null ? null : changedLines.length > 0,
    changedFileCount: statusOutput === null ? null : changedLines.length,
    ...(statusOutput === null
      ? { unavailableReason: 'git status unavailable; dirty-worktree state unknown' }
      : {}),
  };
}

export function canonicalJsonHash(value: unknown): string {
  const normalized = JSON.stringify(sortKeysDeep(value));
  return createHash('sha256')
    .update(normalized ?? 'undefined')
    .digest('hex');
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return Object.fromEntries(entries.map(([key, child]) => [key, sortKeysDeep(child)]));
  }
  return value;
}

export function safeReadText(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

export function safeReadJson<T = unknown>(filePath: string): T | null {
  const text = safeReadText(filePath);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
