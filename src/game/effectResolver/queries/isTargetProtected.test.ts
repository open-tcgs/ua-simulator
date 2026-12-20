import { describe, it, expect, vi } from 'vitest';
import {
  isTargetProtected,
  evaluateProtectionRulesForTarget,
  getActiveProtectionRulesForTarget,
} from './isTargetProtected';
import { createTestCard, createTestGameState } from '../../test/factories';
import { ProtectionRule } from '@core-types';
import { isAbilitySuppressed } from './isAbilitySuppressed';

function rule(partial: ProtectionRule): ProtectionRule {
  return { actions: ['all'], enforcement: { mode: 'block' }, ...partial };
}

function createTargetWithProtection(protection: ProtectionRule[]) {
  return createTestCard({
    gameCardId: 'target',
    name: 'Target',
    abilities: [
      {
        id: 'test-protection',
        timing: 'continuous',
        passive: true,
        protection,
        actions: [],
      },
    ],
  });
}

describe('isTargetProtected', () => {
  it('limits a passive protection grant to its declared recipient zones', () => {
    const G = createTestGameState();
    const protection = rule({ actions: ['choose'], sourceOwner: 'opponent' });
    const giver = createTestCard({
      gameCardId: 'giver',
      abilities: [
        {
          id: 'field-only-protection',
          timing: 'continuous',
          actions: [
            {
              type: 'grantTargetingProtection',
              target: 'all',
              restrictions: { name: 'Protected Character', zones: ['frontLine', 'energyLine'] },
              protections: [protection],
            },
          ],
        },
      ],
    });
    const front = createTestCard({ gameCardId: 'front', name: 'Protected Character' });
    const energy = createTestCard({ gameCardId: 'energy', name: 'Protected Character' });
    const hand = createTestCard({ gameCardId: 'hand', name: 'Protected Character' });
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine = [giver, front];
    G.playerField.energyLine = [energy];
    G.playerField.hand = [hand];
    G.playerTwoField.frontLine = [source];

    expect(isTargetProtected(G, front, source.gameCardId, '1', 'choose')).toBe(true);
    expect(isTargetProtected(G, energy, source.gameCardId, '1', 'choose')).toBe(true);
    expect(isTargetProtected(G, hand, source.gameCardId, '1', 'choose')).toBe(false);
    expect(getActiveProtectionRulesForTarget(G, hand)).toEqual([]);
  });

  it('discovers activated protection metadata without reading unrelated conditions', () => {
    const G = createTestGameState();
    const protection = rule({ actions: ['choose'], sourceOwner: 'opponent' });
    const target = createTargetWithProtection([protection]);
    target.abilities[0]!.timing = 'activateMain';
    target.abilities[0]!.passive = false;
    const unrelated = { id: 'unrelated', timing: 'continuous' as const, actions: [] };
    const readConditions = vi.fn(() => []);
    Object.defineProperty(unrelated, 'conditions', { get: readConditions });
    target.abilities.push(unrelated);
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine = [target];
    G.playerTwoField.frontLine = [source];

    expect(getActiveProtectionRulesForTarget(G, target, '1')).toEqual([protection]);
    expect(isTargetProtected(G, target, source.gameCardId, '1', 'choose')).toBe(true);
    expect(readConditions).not.toHaveBeenCalled();
  });

  it('keeps resolved snapshot and field-wide matching on their respective BP bases', () => {
    const G = createTestGameState();
    const target = createTestCard({
      gameCardId: 'protected-target',
      power: 3000,
      abilities: [
        {
          id: 'live-power',
          timing: 'continuous',
          actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
        },
      ],
    });
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine = [target];
    G.playerTwoField.frontLine = [source];
    const protection = rule({ actions: ['choose'], sourceOwner: 'opponent' });
    const grant = {
      type: 'targetingProtection',
      playerId: '0',
      sourceCardId: 'resolved-source',
      duration: 'turn',
      protection: [protection],
      targetRestrictions: { bpMax: 3500 },
    } as const;
    G.fieldEffects = [
      {
        type: 'resolvedCardAttribute',
        attribute: 'bp',
        amount: 500,
        duration: 'turn',
        playerId: '0',
        targetCardId: target.gameCardId,
      },
      { ...grant, protection: [protection] },
    ];

    expect(getActiveProtectionRulesForTarget(G, target)).toEqual([protection]);
    expect(isTargetProtected(G, target, source.gameCardId, '1', 'choose')).toBe(true);

    G.fieldEffects[1] = { ...grant, scope: 'playerField' as const, protection: [protection] };
    expect(getActiveProtectionRulesForTarget(G, target)).toEqual([]);
    expect(isTargetProtected(G, target, source.gameCardId, '1', 'choose')).toBe(false);
  });

  it('qualifies resting protection only for effective rest-like switch operations', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({ actions: ['switchState'], targetState: 'resting', sourceOwner: 'opponent' }),
    ]);
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;

    expect(isTargetProtected(G, target, source.gameCardId, '1', 'switchState')).toBe(false);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'switchState',
        undefined,
        'ability',
        undefined,
        false,
        undefined,
        {
          requestedState: 'resting',
          effectiveState: 'resting',
        },
      ),
    ).toBe(true);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'switchState',
        undefined,
        'ability',
        undefined,
        false,
        undefined,
        {
          requestedState: 'active',
          effectiveState: 'active',
        },
      ),
    ).toBe(false);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'switchState',
        undefined,
        'ability',
        undefined,
        false,
        undefined,
        {
          requestedState: 'resting',
          effectiveState: 'freeze',
        },
      ),
    ).toBe(true);
  });

  it('threads operation context through passive granted protection', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'passive-source',
      abilities: [
        {
          id: 'passive-rest-protection',
          timing: 'continuous',
          passive: true,
          actions: [
            {
              type: 'grantTargetingProtection',
              target: 'all',
              restrictions: { name: 'Protected', targetField: 'opponent' },
              protections: [
                {
                  actions: ['switchState'],
                  targetState: 'resting',
                  sourceOwner: 'any',
                  enforcement: { mode: 'block' },
                },
              ],
            },
          ],
        },
      ],
    });
    const target = createTestCard({ gameCardId: 'passive-target', name: 'Protected' });
    G.playerField.frontLine[0] = source;
    G.playerTwoField.frontLine[0] = target;

    expect(isTargetProtected(G, target, source.gameCardId, '0', 'switchState')).toBe(false);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '0',
        'switchState',
        undefined,
        'ability',
        undefined,
        false,
        undefined,
        {
          requestedState: 'resting',
          effectiveState: 'resting',
        },
      ),
    ).toBe(true);
  });

  it('matches negative-only modifyBP protection using the resolved amount', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({
        actions: ['modifyBP'],
        modifierSign: 'negative',
        sourceOwner: 'any',
      }),
    ]);
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;

    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'modifyBP',
        undefined,
        'ability',
        undefined,
        false,
        -1000,
      ),
    ).toBe(true);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'modifyBP',
        undefined,
        'ability',
        undefined,
        false,
        1000,
      ),
    ).toBe(false);
    expect(
      isTargetProtected(
        G,
        target,
        source.gameCardId,
        '1',
        'modifyBP',
        undefined,
        'ability',
        undefined,
        false,
        0,
      ),
    ).toBe(false);
    // A query that cannot resolve the modifier must fail closed for a qualified rule.
    expect(isTargetProtected(G, target, source.gameCardId, '1', 'modifyBP')).toBe(false);
  });

  it('should return false if card has no protection', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', name: 'Target' });
    const source = createTestCard({ gameCardId: 'source', name: 'Source' });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;

    expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
  });

  it('suppresses printed protection while retaining granted protection', () => {
    const protection = [
      rule({
        sources: ['character'],
        sourceOwner: 'opponent',
        sourceRestrictions: { name: 'Base' },
      }),
    ];
    const target = createTargetWithProtection(protection);
    target.tempAbilities = [
      {
        ...target.abilities[0]!,
        id: 'granted-protection',
        protection: [
          rule({
            sources: ['character'],
            sourceOwner: 'opponent',
            sourceRestrictions: { name: 'Granted' },
          }),
        ],
      },
    ];
    target.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    const source = createTestCard({ gameCardId: 'source', name: 'Granted', type: 'character' });
    const G = createTestGameState();
    G.playerField.frontLine = [target];
    G.playerTwoField.frontLine = [source];

    expect(isAbilitySuppressed(target, target.abilities[0]!)).toBe(true);
    expect(isTargetProtected(G, target, source.gameCardId, '1')).toBe(true);
    target.tempAbilities = [];
    expect(isTargetProtected(G, target, source.gameCardId, '1')).toBe(false);
  });

  it('does not evaluate a history-only ability while checking targeting protection', () => {
    const G = createTestGameState();
    const target = createTestCard({
      gameCardId: 'target',
      type: 'event',
      abilities: [
        {
          id: 'history-only',
          timing: 'duringYourTurn',
          actions: [],
          conditions: [
            {
              type: 'historyCheck',
              value: 'playedThisTurn',
              operator: '>=',
              count: 1,
              restrictions: { type: 'event' },
            },
          ],
        },
      ],
    });
    const source = createTestCard({ gameCardId: 'source', name: 'Source' });

    G.playerId = '0';
    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;
    G.turnHistory.events = [
      { type: 'playedCard', cardId: 'target', playerId: '0', zone: 'frontLine', cardType: 'event' },
    ];

    expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
  });

  it('should detect ability-based targetingProtection', () => {
    const G = createTestGameState();
    const target = createTestCard({
      gameCardId: 'target',
      name: 'Ability Target',
      abilities: [
        {
          id: 'test-protection',
          timing: 'continuous',
          passive: true,
          protection: [rule({ sources: ['event'], sourceOwner: 'opponent' })],
          actions: [],
        },
      ],
    });

    const source = createTestCard({
      gameCardId: 'source',
      name: 'Event Source',
      type: 'event',
    });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.hand = [source];

    expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
  });

  it('should block opponent event if protected against events', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({ sources: ['event'], sourceOwner: 'opponent' }),
    ]);

    const source = createTestCard({
      gameCardId: 'source',
      name: 'Event Source',
      type: 'event',
    });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.hand = [source]; // Source is in opponent's hand

    // Player 1 (opponent) uses the event ability on Player 0's target
    expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
  });

  it('should NOT block own event if protected against opponent events', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({ sources: ['event'], sourceOwner: 'opponent' }),
    ]);

    const source = createTestCard({
      gameCardId: 'source',
      name: 'My Event',
      type: 'event',
    });

    G.playerField.frontLine[0] = target;
    G.playerField.hand = [source];

    // Player 0 (self) uses the event ability on their own target
    expect(isTargetProtected(G, target, 'source', '0')).toBe(false);
  });

  it('should restrict moveToZone protection to the configured destination', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({ actions: ['moveToZone'], destinationZone: 'hand', sourceOwner: 'any' }),
    ]);
    const source = createTestCard({ gameCardId: 'source', name: 'Source' });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;

    expect(isTargetProtected(G, target, 'source', '1', 'moveToZone', 'hand')).toBe(true);
    expect(isTargetProtected(G, target, 'source', '1', 'moveToZone', 'sidelined')).toBe(false);
    expect(isTargetProtected(G, target, 'source', '1', 'sideline', 'hand')).toBe(false);
  });

  it('should preserve action-type-only protection across destinations', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([rule({ actions: ['moveToZone'] })]);
    const source = createTestCard({ gameCardId: 'source', name: 'Source' });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = source;

    expect(isTargetProtected(G, target, 'source', '1', 'moveToZone', 'hand')).toBe(true);
    expect(isTargetProtected(G, target, 'source', '1', 'moveToZone', 'sidelined')).toBe(true);
  });

  it('should block if named protector is on field', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([rule({ protectedBy: 'Protector' })]);

    const protector = createTestCard({ gameCardId: 'protector', name: 'Protector' });
    const source = createTestCard({ gameCardId: 'source', name: 'Any Source' });

    G.playerField.frontLine[0] = target;
    G.playerField.energyLine[0] = protector;
    G.playerTwoField.hand = [source];

    expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
  });

  it('should NOT block if named protector is NOT on field', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([rule({ protectedBy: 'Protector' })]);

    const source = createTestCard({ gameCardId: 'source', name: 'Any Source' });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.hand = [source];

    expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
  });

  it('should block if ANY of multiple protections match', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      rule({ sources: ['event'], sourceOwner: 'any' }), // Protection 1: all events
      rule({ sources: ['character'], sourceOwner: 'opponent' }), // Protection 2: opponent characters
    ]);

    const source1 = createTestCard({ gameCardId: 'source1', name: 'Event', type: 'event' });
    const source2 = createTestCard({
      gameCardId: 'source2',
      name: 'Opponent Character',
      type: 'character',
    });

    G.playerField.frontLine[0] = target;
    G.playerField.hand = [source1];
    G.playerTwoField.hand = [source2];

    expect(isTargetProtected(G, target, 'source1', '0')).toBe(true); // Own event blocked by P1
    expect(isTargetProtected(G, target, 'source2', '1')).toBe(true); // Opponent char blocked by P2
  });

  describe('Feature 1: sourceRestrictions', () => {
    it('should block if source matches sourceRestrictions (un-raided check)', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { excludeRaid: true } }), // Protected against un-raided sources
      ]);

      const source = createTestCard({
        gameCardId: 'source',
        name: 'Un-raided Source',
        raidTargets: [],
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
    });

    it('should NOT block if source does NOT match sourceRestrictions (raided check)', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { excludeRaid: true } }),
      ]);

      const source = createTestCard({
        gameCardId: 'source',
        name: 'Raided Source',
        raidTargets: ['base-id'], // Simulating a raided card
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
    });

    it('should gracefully handle empty sourceCardId (edge case)', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { color: ['blue'] } }),
      ]);

      G.playerField.frontLine[0] = target;

      // Passing empty string as sourceId
      expect(isTargetProtected(G, target, '', '1')).toBe(false);
    });

    it('should work symmetrically for Player 2 (symmetry check)', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { excludeRaid: true } }),
      ]);

      const source = createTestCard({
        gameCardId: 'source',
        name: 'Un-raided Source',
        raidTargets: [],
      });

      // Target is on Player 2 field, Player 1 is attacking
      G.playerTwoField.frontLine[0] = target;
      G.playerField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '0')).toBe(true);
    });
  });

  describe('Feature 2: Field Effect Protection', () => {
    it('should block if a field effect matches the target and source', () => {
      const G = createTestGameState();
      const target = createTestCard({ gameCardId: 'target-id', name: 'Target' });
      const source = createTestCard({
        gameCardId: 'source-id',
        name: 'Opponent Character',
        type: 'character',
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      G.fieldEffects.push({
        type: 'targetingProtection',
        targetRestrictions: { cardId: ['target-id'] },
        protection: [rule({ sources: ['character'], sourceOwner: 'opponent' })],
        sourceCardId: 'some-other-card',
        playerId: '0',
        duration: 'turn',
      });

      expect(isTargetProtected(G, target, 'source-id', '1')).toBe(true);
    });

    it('should NOT block if the field effect does NOT match the target', () => {
      const G = createTestGameState();
      const target = createTestCard({ gameCardId: 'target-id', name: 'Target' });
      const other = createTestCard({ gameCardId: 'other-id', name: 'Other' });
      const source = createTestCard({
        gameCardId: 'source-id',
        name: 'Opponent Character',
        type: 'character',
      });

      G.playerField.frontLine[0] = target;
      G.playerField.frontLine[1] = other;
      G.playerTwoField.frontLine[0] = source;

      G.fieldEffects.push({
        type: 'targetingProtection',
        targetRestrictions: { cardId: ['other-id'] },
        protection: [rule({ sources: ['character'], sourceOwner: 'opponent' })],
        sourceCardId: 'some-other-card',
        playerId: '0',
        duration: 'turn',
      });

      expect(isTargetProtected(G, target, 'source-id', '1')).toBe(false);
    });

    it('should NOT block if the field effect does NOT match the source', () => {
      const G = createTestGameState();
      const target = createTestCard({ gameCardId: 'target-id', name: 'Target' });
      const source = createTestCard({
        gameCardId: 'source-id',
        name: 'Opponent Character',
        type: 'character',
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      G.fieldEffects.push({
        type: 'targetingProtection',
        targetRestrictions: { cardId: ['target-id'] },
        protection: [rule({ sources: ['event'], sourceOwner: 'any' })], // Only protected from events
        sourceCardId: 'some-other-card',
        playerId: '0',
        duration: 'turn',
      });

      expect(isTargetProtected(G, target, 'source-id', '1')).toBe(false);
    });
  });

  describe('Feature 3: targetingProtection conditions and isRaided', () => {
    it('should block if source matches isRaided: false', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { isRaided: false } }),
      ]);

      const source = createTestCard({
        gameCardId: 'source',
        name: 'Non-raided Source',
        isRaided: false,
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
    });

    it('should NOT block if source matches isRaided: false but source isRaided is true', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sourceRestrictions: { isRaided: false } }),
      ]);

      const source = createTestCard({
        gameCardId: 'source',
        name: 'Raided Source',
        isRaided: true,
      });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
    });

    it('should block during opponent turn if condition is duringOpponentsTurn', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ conditions: [{ type: 'duringOpponentsTurn' }] }),
      ]);

      const source = createTestCard({ gameCardId: 'source', name: 'Source' });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // When player 1 (opponent) is active, it IS the opponent's turn for player 0
      G.playerId = '1';
      expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
    });

    it('should NOT block during own turn if condition is duringOpponentsTurn', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ conditions: [{ type: 'duringOpponentsTurn' }] }),
      ]);

      const source = createTestCard({ gameCardId: 'source', name: 'Source' });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // When player 0 (self) is active, it is NOT the opponent's turn for player 0
      G.playerId = '0';
      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
    });
    it('should support protection from abilities (e.g. ProtectionActor pattern)', () => {
      const targetCard = createTestCard({
        gameCardId: 'target',
        isRaided: true,
        abilities: [
          {
            id: 'protectionActor-protection',
            timing: 'duringOpponentsTurn',
            passive: true,
            conditions: [{ type: 'isRaided' }],
            protection: [
              rule({
                sources: ['character'],
                sourceOwner: 'opponent',
                sourceRestrictions: { isRaided: false },
              }),
            ],
            actions: [],
          },
        ],
      });

      const sourceCard = createTestCard({
        gameCardId: 'source',
        type: 'character',
        isRaided: false,
      });
      const G = createTestGameState();
      G.playerField.frontLine = [targetCard];
      G.playerTwoField.frontLine = [sourceCard];
      G.playerId = '1';

      // Protected because target is raided (ability condition met) and source is NOT raided
      expect(isTargetProtected(G, targetCard, 'source', '1')).toBe(true);

      // NOT protected if target is NOT raided
      targetCard.isRaided = false;
      expect(isTargetProtected(G, targetCard, 'source', '1')).toBe(false);

      // NOT protected if source is raided
      targetCard.isRaided = true;
      sourceCard.isRaided = true;
      expect(isTargetProtected(G, targetCard, 'source', '1')).toBe(false);
    });

    it('should support cross-card passive grantTargetingProtection during the opponent turn', () => {
      const G = createTestGameState();
      const fixtureDR = createTestCard({
        gameCardId: 'fixtureDR',
        name: 'SampleEF SampleBS',
        abilities: [
          {
            id: 'fixtureDR-protection',
            timing: 'duringOpponentsTurn',
            passive: true,
            actions: [
              {
                type: 'grantTargetingProtection',
                target: 'all',
                restrictions: { name: 'SampleBR SampleBS' },
                protections: [rule({ sourceOwner: 'opponent' })],
              },
            ],
          },
        ],
      });
      const target = createTestCard({
        gameCardId: 'target',
        name: 'SampleBR SampleBS',
        type: 'character',
      });
      const source = createTestCard({
        gameCardId: 'source',
        name: 'Opponent Source',
        type: 'character',
      });

      G.turnPlayerId = '1';
      G.playerField.frontLine = [fixtureDR, target];
      G.playerTwoField.frontLine = [source];

      expect(isTargetProtected(G, target, 'source', '1')).toBe(true);
      expect(isTargetProtected(G, target, 'source', '1', 'snipe')).toBe(true);
    });

    it('should not apply SampleEF-style passive protection during the owner turn', () => {
      const G = createTestGameState();
      const fixtureDR = createTestCard({
        gameCardId: 'fixtureDR',
        name: 'SampleEF SampleBS',
        abilities: [
          {
            id: 'fixtureDR-protection',
            timing: 'duringOpponentsTurn',
            passive: true,
            actions: [
              {
                type: 'grantTargetingProtection',
                target: 'all',
                restrictions: { name: 'SampleBR SampleBS' },
                protections: [rule({ sourceOwner: 'opponent' })],
              },
            ],
          },
        ],
      });
      const target = createTestCard({
        gameCardId: 'target',
        name: 'SampleBR SampleBS',
        type: 'character',
      });
      const source = createTestCard({
        gameCardId: 'source',
        name: 'Opponent Source',
        type: 'character',
      });

      G.turnPlayerId = '0';
      G.playerField.frontLine = [fixtureDR, target];
      G.playerTwoField.frontLine = [source];

      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
    });
  });

  describe('checkProtectionOwner robust resolution tests', () => {
    it('should correctly resolve sourceOwner for Player 0 event card in resolution zone targeting Player 1 unit', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sources: ['event'], sourceOwner: 'opponent' }),
      ]);
      const source = createTestCard({
        gameCardId: 'source-event',
        name: 'Player 0 Event',
        type: 'event',
      });

      // Target is Player 1's unit
      G.playerTwoField.frontLine[0] = target;

      // Source is in Player 0's resolution zone
      G.resolution = [source];

      // Player 0 plays the event card targeting Player 1's unit (acting player = '0')
      expect(isTargetProtected(G, target, 'source-event', '0')).toBe(true);
    });

    it('should correctly resolve sourceOwner for Player 0 event card in sidelined zone targeting Player 1 unit', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sources: ['event'], sourceOwner: 'opponent' }),
      ]);
      const source = createTestCard({
        gameCardId: 'source-event',
        name: 'Player 0 Event',
        type: 'event',
      });

      // Target is Player 1's unit
      G.playerTwoField.frontLine[0] = target;

      // Source is in Player 0's sidelined zone
      G.playerField.sidelined = [source];

      // Player 0 plays the event card targeting Player 1's unit
      expect(isTargetProtected(G, target, 'source-event', '0')).toBe(true);
    });

    it('should work symmetrically when Player 1 is target and Player 0 is event source (Player 2 case)', () => {
      const G = createTestGameState();
      const target = createTargetWithProtection([
        rule({ sources: ['event'], sourceOwner: 'opponent' }),
      ]);
      const source = createTestCard({
        gameCardId: 'source-event',
        name: 'Player 0 Event',
        type: 'event',
      });

      // Target is on Player 1's side (index '1')
      G.playerTwoField.frontLine[0] = target;

      // Source is on Player 0's side (index '0')
      G.playerField.hand = [source];

      // Player 0 (opponent of Player 1) targets Player 1's protected unit
      expect(isTargetProtected(G, target, 'source-event', '0')).toBe(true);
    });
  });

  describe('Feature 4: ProtectionRule (New Schema)', () => {
    it('should block character and event sources when sources contains both', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'new-proto-1',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['character', 'event'],
                actions: ['all'],
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });

      const charSource = createTestCard({ gameCardId: 'char-src', type: 'character' });
      const eventSource = createTestCard({ gameCardId: 'event-src', type: 'event' });
      const siteSource = createTestCard({ gameCardId: 'site-src', type: 'site' });

      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = charSource;
      G.playerTwoField.hand = [eventSource];
      G.playerTwoField.energyLine[0] = siteSource;

      // Block character
      expect(isTargetProtected(G, target, 'char-src', '1')).toBe(true);
      // Block event
      expect(isTargetProtected(G, target, 'event-src', '1')).toBe(true);
      // Do not block site
      expect(isTargetProtected(G, target, 'site-src', '1')).toBe(false);
    });

    it('should filter trigger sources by triggerTypes', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'new-proto-2',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['trigger'],
                triggerTypes: ['active'],
                actions: ['all'],
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });

      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // Active resolution is active trigger
      G.activeResolution = {
        ability: { id: 'trigger-1', timing: 'onTrigger', triggerType: 'active', actions: [] },
        sourceCardId: 'source',
        playerId: '1',
        phase: 'ITERATING_ACTIONS',
      };
      expect(isTargetProtected(G, target, 'source', '1')).toBe(true);

      // Active resolution is draw trigger (should not be blocked)
      G.activeResolution = {
        ability: { id: 'trigger-2', timing: 'onTrigger', triggerType: 'draw', actions: [] },
        sourceCardId: 'source',
        playerId: '1',
        phase: 'ITERATING_ACTIONS',
      };
      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);
    });

    it('should block specific actions', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'new-proto-3',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                actions: ['sideline'],
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });

      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // Blocks sideline action
      expect(isTargetProtected(G, target, 'source', '1', 'sideline')).toBe(true);
      // Does not block modifyBP action
      expect(isTargetProtected(G, target, 'source', '1', 'modifyBP')).toBe(false);
    });

    it('should respect action-only ProtectionRule objects without widening to all actions', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'new-proto-action-only',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                actions: ['sideline'],
              },
            ],
          },
        ],
      });

      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      expect(isTargetProtected(G, target, 'source', '1', 'sideline')).toBe(true);
      expect(isTargetProtected(G, target, 'source', '1', 'modifyBP')).toBe(false);
    });

    it('should support tax enforcement rules', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'new-proto-4',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['all'],
                enforcement: {
                  mode: 'tax',
                  cost: { ap: 1 },
                },
              },
            ],
          },
        ],
      });

      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // isTargetProtected (which is mode: 'block') should return false (tax is not a hard block)
      expect(isTargetProtected(G, target, 'source', '1')).toBe(false);

      // evaluateProtectionRulesForTarget with mode 'tax' should return the tax rule
      const matched = evaluateProtectionRulesForTarget(G, target, 'source', '1', 'tax', 'choose');
      expect(matched).toHaveLength(1);
      const enforcement = matched[0].enforcement;
      expect(enforcement?.mode).toBe('tax');
      if (enforcement && 'cost' in enforcement) {
        expect(enforcement.cost).toEqual({ ap: 1 });
      }
    });

    it('distinguishes targeted effects from area effects when actions: ["choose"] is used', () => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'choose-protection',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['choose'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });
      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = target;
      G.playerTwoField.frontLine[0] = source;

      // Targeted action (isAreaEffect = false / undefined): protected from being chosen
      expect(isTargetProtected(G, target, 'source', '1', 'modifyBP')).toBe(true);
      expect(
        isTargetProtected(
          G,
          target,
          'source',
          '1',
          'modifyBP',
          undefined,
          'ability',
          undefined,
          false,
        ),
      ).toBe(true);

      // Area action (isAreaEffect = true): NOT protected by "choose" protection
      expect(
        isTargetProtected(
          G,
          target,
          'source',
          '1',
          'modifyBP',
          undefined,
          'ability',
          undefined,
          true,
        ),
      ).toBe(false);
    });

    it('protects against area effects when actions: ["modifyBP"] or actions: ["all"] is used', () => {
      const G = createTestGameState();
      const bpImmuneTarget = createTestCard({
        gameCardId: 'bp-immune',
        abilities: [
          {
            id: 'bp-protection',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['modifyBP'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });
      const fullImmuneTarget = createTestCard({
        gameCardId: 'full-immune',
        abilities: [
          {
            id: 'all-protection',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['all'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });
      const source = createTestCard({ gameCardId: 'source', type: 'character' });
      G.playerField.frontLine[0] = bpImmuneTarget;
      G.playerField.frontLine[1] = fullImmuneTarget;
      G.playerTwoField.frontLine[0] = source;

      // Both should be protected even against area effects
      expect(
        isTargetProtected(
          G,
          bpImmuneTarget,
          'source',
          '1',
          'modifyBP',
          undefined,
          'ability',
          undefined,
          true,
        ),
      ).toBe(true);
      expect(
        isTargetProtected(
          G,
          fullImmuneTarget,
          'source',
          '1',
          'modifyBP',
          undefined,
          'ability',
          undefined,
          true,
        ),
      ).toBe(true);
    });
  });
});
