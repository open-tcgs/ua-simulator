import { describe, expect, it } from 'vitest';
import { PlayCardActionSchema } from './playCard';

describe('PlayCardActionSchema', () => {
  const lineDependentPlay = {
    type: 'playCard',
    target: 'choice',
    playStateByLine: { frontLine: 'resting', energyLine: 'active' },
  };

  it('accepts a complete or partial ordinary field play state by line', () => {
    expect(PlayCardActionSchema.parse(lineDependentPlay)).toEqual(lineDependentPlay);
    expect(
      PlayCardActionSchema.safeParse({
        ...lineDependentPlay,
        destinationZone: 'energyLine',
        playStateByLine: { energyLine: 'active' },
      }).success,
    ).toBe(true);
  });

  it.each([
    { playStateByLine: {} },
    { playStateByLine: { frontLine: 'ready' } },
    { playStateByLine: { frontLine: 'active', sidelined: 'resting' } },
    { playState: 'resting' },
    { conditionalValue: [] },
    { destinationZone: 'sidelined' },
    { raid: true },
    { entryMode: 'playOrRaid' },
    { target: 'directReturnedRaidBase' },
    { target: 'sourceRaidBase' },
    { target: 'departedRaidBase' },
  ])('rejects invalid or conflicting line state %o', (overrides) => {
    expect(PlayCardActionSchema.safeParse({ ...lineDependentPlay, ...overrides }).success).toBe(
      false,
    );
  });

  it.each(['sourceRaidBase', 'departedRaidBase'])(
    'accepts %s as a fixed play target',
    (target) => {
      const action = {
        type: 'playCard',
        target,
        destinationZone: 'energyLine',
        playState: 'resting',
      };
      expect(PlayCardActionSchema.safeParse(action).success).toBe(true);
      expect(PlayCardActionSchema.safeParse({ ...action, isInteractive: true }).success).toBe(
        false,
      );
    },
  );

  it('accepts conditional play states already used by the play-card runtime', () => {
    expect(
      PlayCardActionSchema.safeParse({
        type: 'playCard',
        target: 'choice',
        conditionalValue: [
          { value: 'active', conditions: [{ type: 'zoneCheck', value: 'frontLine' }] },
        ],
      }).success,
    ).toBe(true);
  });

  it('accepts the closed mixed ordinary-or-Raid entry mode with saved results', () => {
    expect(
      PlayCardActionSchema.safeParse({
        type: 'playCard',
        target: 'choice',
        entryMode: 'playOrRaid',
        saveResultAs: 'reunionEntries',
        minSelection: 0,
        maxSelection: 2,
      }).success,
    ).toBe(true);
  });

  it('rejects mixing the closed entry mode with legacy raid:true', () => {
    expect(
      PlayCardActionSchema.safeParse({
        type: 'playCard',
        target: 'choice',
        entryMode: 'playOrRaid',
        raid: true,
      }).success,
    ).toBe(false);
  });

  it('rejects mixed entry mode on direct returned Raid-base replay', () => {
    expect(
      PlayCardActionSchema.safeParse({
        type: 'playCard',
        target: 'directReturnedRaidBase',
        playState: 'resting',
        zones: ['sidelined'],
        restrictions: { zones: ['sidelined'], energyMax: 3 },
        entryMode: 'playOrRaid',
      }).success,
    ).toBe(false);
  });
});
