import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getEngineVersionInfo, ENGINE_ROOT_DIR } from '../meta/provenance';
import { inspectCapability } from './inspectCapability';

function writeTempFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

describe('inspectCapability', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('returns capability index summary and freshness metadata when no query is provided', () => {
    const result = inspectCapability();

    expect(result.found).toBe(true);
    expect(result.supportStatus).toBe('registered');
    expect(result.query).toBeNull();
    expect(result.runtimeRegistration.totalActionTypes).toBeGreaterThan(0);
    expect(result.runtimeRegistration.totalConditionTypes).toBeGreaterThan(0);
    expect(result.indexSummary?.actionTypes).toContain('moveLookedCards');
    expect(result.indexSummary?.conditionTypes).toContain('isRaided');
    expect(result.freshness.capabilitiesPath).toBe('capabilities/ENGINE_CAPABILITIES.json');
    expect(result.freshness.digestPath).toBe('docs/ENGINE_DIGEST.md');
  });

  it('does not report enclosing Git metadata for a source directory', () => {
    const nested = path.join(ENGINE_ROOT_DIR, 'mcp');
    expect(getEngineVersionInfo(nested)).toMatchObject({
      gitSha: null,
      dirty: null,
      changedFileCount: null,
    });
    const fallback = inspectCapability({}, nested);
    expect(fallback.indexSummary?.actionTypes).toContain('draw');
    expect(fallback.indexSummary?.conditionTypes).toContain('isRaided');
    expect(fallback.freshness.version).toEqual(getEngineVersionInfo(nested));
  });

  it('scopes the index and uses canonical source paths for mixed-case queries', () => {
    const index = inspectCapability({ category: 'condition' }).indexSummary;
    expect(index).toMatchObject({
      actionTypes: [],
      executionPatterns: [],
      enums: [],
      invariantCount: 0,
    });
    expect(index?.conditionTypes).toContain('isRaided');
    const result = inspectCapability({ query: 'DrAw', category: 'action' });
    expect(result.query).toBe('DrAw');
    expect(result.match?.sourceLocations).toContain(path.join('src', 'game', 'actions', 'draw.ts'));
  });

  it('finds supported ActionType with digest sections and source paths', () => {
    const result = inspectCapability({ query: 'moveLookedCards' });

    expect(result.found).toBe(true);
    expect(result.supportStatus).toBe('registered');
    expect(result.runtimeRegistration.actionHandlerRegistered).toBe(true);
    expect(result.match?.actions.some((a) => a.type === 'moveLookedCards')).toBe(true);
    expect(result.match?.sourceLocations.length).toBeGreaterThan(0);
  });

  it('flags an unknown capability with unsupported_capability gapGuidance', () => {
    const result = inspectCapability({ query: 'totallyUnsupportedQuantumMove' });

    expect(result.found).toBe(false);
    expect(result.supportStatus).toBe('unsupported');
    expect(result.runtimeRegistration.actionHandlerRegistered).toBe(false);
    expect(result.runtimeRegistration.conditionRegistryRegistered).toBe(false);
    expect(result.gapGuidance).toEqual({
      gapType: 'unsupported_capability',
      message:
        "Capability 'totallyUnsupportedQuantumMove' is not registered in live engine capabilities or ENGINE_CAPABILITIES.json.",
      doNotModifyEngine: true,
    });
  });

  it('scopes support checks strictly by requested category to avoid cross-category false positives', () => {
    const actionAsCondition = inspectCapability({ query: 'draw', category: 'condition' });
    expect(actionAsCondition.found).toBe(false);
    expect(actionAsCondition.supportStatus).toBe('unsupported');
    expect(actionAsCondition.runtimeRegistration.actionHandlerRegistered).toBe(true);
    expect(actionAsCondition.runtimeRegistration.conditionRegistryRegistered).toBe(false);
    expect(actionAsCondition.gapGuidance?.gapType).toBe('unsupported_capability');
    expect(actionAsCondition.gapGuidance?.message).toContain("under category 'condition'");

    const conditionAsAction = inspectCapability({ query: 'isRaided', category: 'action' });
    expect(conditionAsAction.found).toBe(false);
    expect(conditionAsAction.supportStatus).toBe('unsupported');
    expect(conditionAsAction.runtimeRegistration.conditionRegistryRegistered).toBe(true);
  });

  it('distinguishes documented_only digest hits from registered engine capabilities', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ua-cap-test-'));
    tempDirs.push(tmpRoot);

    writeTempFile(
      path.join(tmpRoot, 'capabilities/ENGINE_CAPABILITIES.json'),
      JSON.stringify({ actionTypes: [], conditionTypes: [], enums: {}, invariants: [] }),
    );
    writeTempFile(
      path.join(tmpRoot, 'docs/ENGINE_DIGEST.md'),
      '## DraftNotes\nMentioned prose keyword `futureQuantumKeyword` not yet implemented.\n',
    );
    const allCategory = inspectCapability(
      { query: 'futureQuantumKeyword', category: 'all' },
      tmpRoot,
    );
    expect(allCategory.found).toBe(true);
    expect(allCategory.supportStatus).toBe('documented_only');
    expect(allCategory.match?.digestSections).toHaveLength(1);
    expect(allCategory.match?.sourceLocations).toEqual([]);

    const scopedAction = inspectCapability(
      { query: 'futureQuantumKeyword', category: 'action' },
      tmpRoot,
    );
    expect(scopedAction.found).toBe(false);
    expect(scopedAction.supportStatus).toBe('unsupported');
  });
});
