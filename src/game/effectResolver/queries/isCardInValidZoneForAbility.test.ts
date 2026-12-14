import { describe, it, expect } from 'vitest';
import { isCardInValidZoneForAbility } from './isCardInValidZoneForAbility';
import { createTestGameState, createTestCard, createTestAbility } from '../../test/factories';

describe('isCardInValidZoneForAbility', () => {
  const sourceCardId = 'test-source-card';

  it('should return true if the card cannot be found in the game state (fallback / no regression)', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ timing: 'activateMain' });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return true for activateMain when the card is on the frontLine', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];

    const ability = createTestAbility({ timing: 'activateMain' });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return true for activateMain when the card is on the energyLine', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.energyLine = [card];

    const ability = createTestAbility({ timing: 'activateMain' });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return false for activateMain when the card is sidelined and has no sideline condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.sidelined = [card];

    const ability = createTestAbility({ timing: 'activateMain', conditions: [] });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(false);
  });

  it('should return true for activateMain when the card is sidelined and has an explicit sideline condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.sidelined = [card];

    const ability = createTestAbility({
      timing: 'activateMain',
      conditions: [{ type: 'zoneCheck', value: 'sidelined' }],
    });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return false for activateMain when the card is in removal and has no removal condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.removal = [card];

    const ability = createTestAbility({ timing: 'activateMain', conditions: [] });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(false);
  });

  it('should return true for activateMain when the card is in removal and has an explicit removal condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.removal = [card];

    const ability = createTestAbility({
      timing: 'activateMain',
      conditions: [{ type: 'zoneCheck', value: 'removal' }],
    });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return false for activateMain when the card is in hand and has no hand condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.hand = [card];

    const ability = createTestAbility({ timing: 'activateMain', conditions: [] });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(false);
  });

  it('should return true for activateMain when the card is in hand and has an explicit hand condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.hand = [card];

    const ability = createTestAbility({
      timing: 'activateMain',
      conditions: [{ type: 'zoneCheck', value: 'hand' }],
    });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('should return true for other timings regardless of zone', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.sidelined = [card];

    const ability = createTestAbility({ timing: 'onPlayed' });

    const result = isCardInValidZoneForAbility(G, ability, sourceCardId);
    expect(result).toBe(true);
  });

  it('allows a triggerZones ability only from a declared zone', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.hand = [card];

    const ability = createTestAbility({
      timing: 'onAttackEnd',
      triggerZones: ['hand'],
    });

    expect(isCardInValidZoneForAbility(G, ability, sourceCardId)).toBe(true);
  });

  it('rejects a triggerZones ability when the card is outside declared zones', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];

    const ability = createTestAbility({
      timing: 'onAttackEnd',
      triggerZones: ['hand'],
    });

    expect(isCardInValidZoneForAbility(G, ability, sourceCardId)).toBe(false);
  });

  it('rejects an onSidelined observer ability (with isNotSource) when card is in sideline without explicit sideline condition', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.sidelined = [card];

    const ability = createTestAbility({
      timing: 'onSidelined',
      conditions: [{ type: 'isNotSource' }],
    });

    expect(isCardInValidZoneForAbility(G, ability, sourceCardId)).toBe(false);
  });

  it('allows an onSidelined self-departure ability (without isNotSource) when card is in sideline', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.sidelined = [card];

    const ability = createTestAbility({
      timing: 'onSidelined',
      conditions: [],
    });

    expect(isCardInValidZoneForAbility(G, ability, sourceCardId)).toBe(true);
  });

  it('allows an onSidelined observer ability when card is on frontLine', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: sourceCardId });
    G.playerField.frontLine = [card];

    const ability = createTestAbility({
      timing: 'onSidelined',
      conditions: [{ type: 'isNotSource' }],
    });

    expect(isCardInValidZoneForAbility(G, ability, sourceCardId)).toBe(true);
  });
});
