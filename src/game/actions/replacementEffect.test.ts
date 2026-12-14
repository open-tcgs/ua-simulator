import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../test/factories';
import { replacementEffectHandler } from './replacementEffect';
import type { GameState, ReplacementEffectAction } from '@core-types';

describe('replacementEffect action', () => {
  it('keeps a restored replacement ID unique after an earlier record expires', () => {
    const G = createTestGameState();
    const action: ReplacementEffectAction = {
      type: 'replacementEffect',
      effectType: 'targetPromptReplacement',
      oneShot: true,
    };
    replacementEffectHandler(G, action, 'out-card', '0', 0);
    replacementEffectHandler(G, action, 'out-card', '0', 0);
    G.fieldEffects.shift();
    const restored = JSON.parse(JSON.stringify(G)) as GameState;

    replacementEffectHandler(restored, action, 'out-card', '0', 0);

    expect(restored.fieldEffects).toEqual([
      expect.objectContaining({ replacementEffectId: 'out-card:targetPromptReplacement:1' }),
      expect.objectContaining({ replacementEffectId: 'out-card:targetPromptReplacement:2' }),
    ]);
  });

  it('does not reuse an earlier activation ID after the registry is emptied', () => {
    const G = createTestGameState();
    const action: ReplacementEffectAction = {
      type: 'replacementEffect',
      effectType: 'targetPromptReplacement',
      oneShot: true,
    };
    replacementEffectHandler(G, action, 'out-card', '0', 0, {
      triggerContext: { playerId: '0', correlationId: 'first' },
    });
    const first = G.fieldEffects.pop();
    replacementEffectHandler(G, action, 'out-card', '0', 0, {
      triggerContext: { playerId: '0', correlationId: 'next' },
    });

    expect(first).toEqual(
      expect.objectContaining({ replacementEffectId: 'out-card:targetPromptReplacement:first:0' }),
    );
    expect(G.fieldEffects).toEqual([
      expect.objectContaining({ replacementEffectId: 'out-card:targetPromptReplacement:next:0' }),
    ]);
  });

  it('preserves target replacement metadata in the field effect', () => {
    const G = createTestGameState();

    replacementEffectHandler(
      G,
      {
        type: 'replacementEffect',
        effectType: 'targetPromptReplacement',
        duration: 'turn',
        oneShot: true,
        consume: 'onReplacementTargetConfirmed',
        activationMatcher: {
          controller: 'self',
          timing: 'activateMain',
          sourceRestrictions: { name: 'Risky Dice' },
        },
        targetReplacement: {
          replace: {
            type: 'chooseTarget',
            target: 'choice',
            count: 1,
            restrictions: {
              zones: ['frontLine', 'energyLine'],
              targetField: 'self',
              type: 'character',
            },
          },
          with: {
            type: 'chooseTarget',
            target: 'choice',
            count: 1,
            restrictions: {
              zones: ['frontLine'],
              targetField: 'opponent',
              type: 'character',
            },
          },
          replaceStrategy: 'firstMatchingAction',
          branchMode: 'offerOriginalAndReplacement',
        },
      },
      'out-card',
      '0',
      0,
    );

    expect(G.fieldEffects).toEqual([
      expect.objectContaining({
        type: 'replacementEffect',
        value: 'targetPromptReplacement',
        effectType: 'targetPromptReplacement',
        replacementEffectId: 'out-card:targetPromptReplacement:0',
        sourceCardId: 'out-card',
        playerId: '0',
        duration: 'turn',
        oneShot: true,
        consume: 'onReplacementTargetConfirmed',
        activationMatcher: {
          controller: 'self',
          timing: 'activateMain',
          sourceRestrictions: { name: 'Risky Dice' },
        },
        targetReplacement: expect.objectContaining({
          replace: expect.objectContaining({
            restrictions: expect.objectContaining({ targetField: 'self' }),
          }),
          with: expect.objectContaining({
            restrictions: expect.objectContaining({ targetField: 'opponent' }),
          }),
        }),
      }),
    ]);
  });
});
