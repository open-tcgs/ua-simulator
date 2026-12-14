import { describe, expect, it } from 'vitest';
import { CONDITION_REGISTRY, type ConditionHandlerRegistry } from './index';
import { bpMinHandler } from './bpMin';

describe('CONDITION_REGISTRY type safety', () => {
  it('registers a handler for every canonical CardCondition discriminant', () => {
    expect(typeof CONDITION_REGISTRY.zoneCheck).toBe('function');
    expect(typeof CONDITION_REGISTRY.anyOf).toBe('function');
    expect(typeof CONDITION_REGISTRY.bpMin).toBe('function');
  });

  it('rejects registering a handler for the wrong condition branch at compile time', () => {
    const invalidRegistry = {
      ...CONDITION_REGISTRY,
      // @ts-expect-error bpMinHandler expects ConditionBranch<'bpMin'>, not ConditionBranch<'zoneCheck'>
      zoneCheck: bpMinHandler,
    } satisfies ConditionHandlerRegistry;

    expect(invalidRegistry).toBeDefined();
  });
});
