import { describe, expect, it, vi } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getEffectiveCardName } from './getEffectiveCardName';
import { matchesRestrictions } from './matchesRestrictions';
import { getNormalPlayOrigin } from './normalPlayOrigin';

function setup(enablerOwner: '0' | '1' = '0') {
  const G = createTestGameState();
  const enabler = createTestCard({ gameCardId: 'survive', name: 'KAMEN RIDER KNIGHT SURVIVE' });
  const renamed = createTestCard({
    gameCardId: 'dark-wing',
    name: 'DARK WING',
    aliases: ['DARK WING'],
    abilities: [
      {
        id: 'dark-wing-name',
        timing: 'continuous',
        conditions: [{ type: 'cardExists', targetCardName: 'KAMEN RIDER KNIGHT SURVIVE' }],
        nameReplacement: { name: 'DARKRAIDER' },
        actions: [],
      },
    ],
  });
  const field = enablerOwner === '0' ? G.playerField : G.playerTwoField;
  field.frontLine.push(enabler, renamed);
  return { G, enabler, renamed };
}

describe('effective conditional card names', () => {
  it('replaces only while the own-field enabler exists', () => {
    const { G, enabler, renamed } = setup();
    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARKRAIDER');
    expect(matchesRestrictions(renamed, { name: 'DARKRAIDER' }, { G, playerId: '0' })).toBe(true);
    expect(matchesRestrictions(renamed, { name: 'DARK WING' }, { G, playerId: '0' })).toBe(false);

    G.playerField.frontLine = G.playerField.frontLine.filter(
      (card) => card.gameCardId !== enabler.gameCardId,
    );
    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARK WING');
    expect(matchesRestrictions(renamed, { name: 'DARKRAIDER' }, { G, playerId: '0' })).toBe(false);
  });

  it('does not activate from an opposing enabler', () => {
    const { G, enabler, renamed } = setup();
    G.playerField.frontLine = G.playerField.frontLine.filter(
      (card) => card.gameCardId !== enabler.gameCardId,
    );
    G.playerTwoField.frontLine.push(enabler);
    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARK WING');
  });

  it('falls back to printed identity only for a recursive self-name check', () => {
    const G = createTestGameState();
    const selfReferential = createTestCard({
      gameCardId: 'self-referential',
      name: 'PRINTED NAME',
      abilities: [
        {
          id: 'self-name',
          timing: 'continuous',
          conditions: [{ type: 'cardExists', targetCardName: 'REPLACED NAME' }],
          nameReplacement: { name: 'REPLACED NAME' },
          actions: [],
        },
      ],
    });
    G.playerField.frontLine.push(selfReferential);
    expect(getEffectiveCardName(G, selfReferential, '0')).toBe('PRINTED NAME');
  });

  it('only evaluates the matching identity or permission declaration', () => {
    const { G, renamed } = setup();
    const permission = {
      id: 'remove-area-permission',
      timing: 'continuous' as const,
      playPermission: {
        originZone: 'removal' as const,
        restrictions: { type: 'character' as const },
      },
      actions: [],
    };
    const readPermissionConditions = vi.fn(() => []);
    Object.defineProperty(permission, 'conditions', { get: readPermissionConditions });
    renamed.abilities.push(permission);
    const removed = createTestCard({ gameCardId: 'removed-character', type: 'character' });
    G.playerField.removal.push(removed);
    const nameAbility = renamed.abilities[0]!;
    const nameConditions = nameAbility.conditions;
    const readNameConditions = vi.fn(() => nameConditions);
    Object.defineProperty(nameAbility, 'conditions', { get: readNameConditions });

    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARKRAIDER');
    expect(readPermissionConditions).not.toHaveBeenCalled();
    readNameConditions.mockClear();

    expect(getNormalPlayOrigin(G, '0', removed.gameCardId)).toBe('removal');
    expect(readPermissionConditions).toHaveBeenCalledTimes(1);
    expect(readNameConditions).not.toHaveBeenCalled();
  });

  it('fails closed when active replacements disagree', () => {
    const { G, renamed } = setup();
    renamed.tempAbilities = [
      {
        id: 'conflicting-name',
        timing: 'continuous',
        conditions: [{ type: 'cardExists', targetCardName: 'KAMEN RIDER KNIGHT SURVIVE' }],
        nameReplacement: { name: 'OTHER NAME' },
        actions: [],
      },
    ];
    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARK WING');
  });

  it('does not activate a suppressed replacement ability', () => {
    const { G, renamed } = setup();
    renamed.suppressedTimings = ['continuous'];
    expect(getEffectiveCardName(G, renamed, '0')).toBe('DARK WING');
  });
});
