import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { getActiveResolutionDecisionToken, INVALID_MOVE } from '@core-types';
import { describe, it, expect } from 'vitest';
import { historyCheckHandler } from './conditions/historyCheck';
import { triggerAbilities } from './logic';
import { resolvePendingAbilityQueue } from './logic';
import {
  orchestrateRaidTarget,
  declineRaidTrigger,
  replaceFieldCard,
  selectAbilityChoice,
  skipPendingAbility,
} from './logic/abilityMoves';
import { getEffectiveMergedKeywordValue } from './queries/cardKeywords';
import { createOnTriggerRaidAbility } from '../abilities';
import { createTestCard, createTestGameState } from '../test/factories';

describe('Raid Trigger Flow', () => {
  it('should present Raid targeting options and execute raid', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    // Setup field: target is in energy line
    G.playerField.energyLine.push(targetCard);

    // Setup pending trigger
    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Raid card is revealed from life
    G.playerField.life = [raidCard];
    G.playerField.hand = [];

    // Start resolution
    const res = resolvePendingAbilityQueue(G, '0');

    // Verify it pauses for target selection
    expect(res.status).toBe('WAITING_FOR_INPUT');
    if (res.status === 'WAITING_FOR_INPUT') {
      expect(res.stage).toBe('pickAbilityTarget');
    }
    expect(G.activeResolution?.validTargets).toContain('target-card');
  });

  it('should auto-complete and move card to hand when no valid targets exist', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
    });

    // Setup field with NO valid targets (wrong name)
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'other', name: 'Other Unit' }));

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Raid card is revealed from life
    G.playerField.life = [raidCard];

    // Start resolution — no valid targets so the engine auto-completes
    const res = resolvePendingAbilityQueue(G, '0');
    expect(res.status).toBe('COMPLETE');

    // The card should have been moved to hand via defaultDestinationZone
    const inHand = G.playerField.hand.some((c) => c.gameCardId === 'raid-card');
    const inLife = G.playerField.life.some((c) => c.gameCardId === 'raid-card');
    expect(inHand).toBe(true);
    expect(inLife).toBe(false);
  });

  it('should find Raid targets on player 2 field (symmetry)', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card-p2',
      name: 'Raid Unit P2',
      raidTargets: ['Target Unit P2'],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card-p2',
      name: 'Target Unit P2',
    });

    // Player 2 field setup
    G.playerTwoField.energyLine.push(targetCard);

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card-p2'),
      sourceCardId: 'raid-card-p2',
      playerId: '1',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    G.playerTwoField.life = [raidCard];

    const res = resolvePendingAbilityQueue(G, '1');

    expect(res.status).toBe('WAITING_FOR_INPUT');
    if (res.status === 'WAITING_FOR_INPUT') {
      expect(res.stage).toBe('pickAbilityTarget');
    }
    expect(G.activeResolution?.validTargets).toContain('target-card-p2');
  });

  it('returns a player 2 Raid trigger with no valid target to player 2 hand', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card-p2-no-target',
      name: 'Raid Unit P2',
      raidTargets: ['Missing Target'],
      abilities: [createOnTriggerRaidAbility('raid-card-p2-no-target')],
    });

    // Life damage has already revealed this card into the shared resolution zone.
    G.resolution = [raidCard];

    triggerAbilities(
      G,
      'onTrigger',
      { playerId: '1', sourceCardId: raidCard.gameCardId },
      undefined,
      [raidCard],
    );

    expect(resolvePendingAbilityQueue(G, '1')).toMatchObject({ stage: 'resolveAbilities' });
    resolvePendingAbilityQueue(G, '1');
    expect(G.playerTwoField.hand).toContainEqual(
      expect.objectContaining({ gameCardId: raidCard.gameCardId }),
    );
    expect(G.playerField.hand).not.toContainEqual(
      expect.objectContaining({ gameCardId: raidCard.gameCardId }),
    );
    expect(G.resolution).not.toContainEqual(
      expect.objectContaining({ gameCardId: raidCard.gameCardId }),
    );
  });
  it('should trigger onPlayed abilities after orchestrateRaidTarget completes', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      abilities: [
        {
          id: 'raid-on-played',
          timing: 'onPlayed',
          description: 'When Played: +1000 BP',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    // Target is on front line
    G.playerField.frontLine.push(targetCard);

    // Setup pending trigger with raid action
    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Card is revealed from life
    G.playerField.life = [raidCard];

    // Start resolution — pause at target selection
    const res = resolvePendingAbilityQueue(G, '0');
    expect(res.status).toBe('WAITING_FOR_INPUT');
    if (res.status === 'WAITING_FOR_INPUT') {
      expect(res.stage).toBe('pickAbilityTarget');
    }

    // Execute the raid via orchestrateRaidTarget
    orchestrateRaidTarget(G, '0', 'target-card', '0');

    expect(
      historyCheckHandler(
        G,
        {
          type: 'historyCheck',
          value: 'completedRaidThisTurn',
          apCostPaid: 0,
          sourceRestrictions: { name: 'Raid Unit', excludeSource: true },
        },
        'another-copy',
        '0',
      ),
    ).toBe(true);

    // After the raid, the onPlayed ability should have executed (modifyBP +1000 to self)
    const raidedUnit = G.playerField.frontLine.find((c) => c.gameCardId === 'raid-card');
    expect(raidedUnit).toBeDefined();
    expect(resolvedBpDelta(G, raidedUnit!)).toBe(1000);
  });

  it('should trigger onPlayed abilities after orchestrateRaidTarget for Player 2 (symmetry)', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card-p2',
      name: 'Raid Unit P2',
      raidTargets: ['Target Unit P2'],
      abilities: [
        {
          id: 'raid-on-played-p2',
          timing: 'onPlayed',
          description: 'When Played: +2000 BP',
          actions: [{ type: 'modifyBP', amount: 2000, target: 'self' }],
        },
      ],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card-p2',
      name: 'Target Unit P2',
    });

    // Player 2 field setup
    G.playerTwoField.frontLine.push(targetCard);

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card-p2'),
      sourceCardId: 'raid-card-p2',
      playerId: '1',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    G.playerTwoField.life = [raidCard];

    // Start resolution
    const res = resolvePendingAbilityQueue(G, '1');
    expect(res.status).toBe('WAITING_FOR_INPUT');

    // Execute the raid
    orchestrateRaidTarget(G, '1', 'target-card-p2', '1');

    // Verify onPlayed executed for Player 2
    const raidedUnit = G.playerTwoField.frontLine.find((c) => c.gameCardId === 'raid-card-p2');
    expect(raidedUnit).toBeDefined();
    expect(resolvedBpDelta(G, raidedUnit!)).toBe(2000);
  });
});

describe('Raid Bug Repro', () => {
  it('Bug 2: should not prompt for raid again after replacement', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-p2',
      name: 'Raid Unit P2',
      raidTargets: ['Target Unit P2'],
      abilities: [
        {
          id: 'raid-p2-activation',
          timing: 'onPlayed',
          description: 'Raid: Switch to active. May move to the front line.',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          choices: [
            {
              id: 'move-to-front',
              description: 'Move to the front line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
            },
            {
              id: 'stay-in-energy',
              description: 'Stay in the energy line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [],
            },
          ],
        },
      ],
    });
    const targetUnit1 = createTestCard({
      gameCardId: 'target-p2-1',
      name: 'Target Unit P2',
    });
    const targetUnit2 = createTestCard({
      gameCardId: 'target-p2-2',
      name: 'Target Unit P2',
    });

    // Player 2 full front line
    for (let i = 0; i < 4; i++) {
      G.playerTwoField.frontLine.push(createTestCard({ gameCardId: `f-${i}`, name: 'Front Unit' }));
    }
    // TWO targets in energy line
    G.playerTwoField.energyLine.push(targetUnit1);
    G.playerTwoField.energyLine.push(targetUnit2);

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-p2'),
      sourceCardId: 'raid-p2',
      playerId: '1',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    G.playerTwoField.life = [raidCard];

    // 1. Initial resolution -> Pause for target selection
    const res = resolvePendingAbilityQueue(G, '1');
    expect(res.status).toBe('WAITING_FOR_INPUT');
    if (res.status === 'WAITING_FOR_INPUT') {
      expect(res.stage).toBe('pickAbilityTarget');
    }

    // 2. Select raid target 1. orchestrateRaidTarget returns WAIT status for the onPlayed ability
    G.stage = 'resolveAbilities';
    const subRes = orchestrateRaidTarget(
      G,
      '1',
      'target-p2-1',
      '1',
      G.pendingPlayCard?.resolutionDecision,
    );

    // In our new flow, orchestrateRaidTarget returns the result of triggerAbilities('onPlayed').
    // Since raid-p2-activation has choices, it returns pickAbilityChoice.
    expect(subRes).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    // Now select move to front line, which will then trigger replacement due to full front line
    const choiceRes = selectAbilityChoice(
      G,
      'move-to-front',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    if (typeof choiceRes === 'string') expect.fail(choiceRes);

    // Drive resolution to hit replacement flow
    const replaceRes = resolvePendingAbilityQueue(G, '1', choiceRes.initialCount);
    expect(replaceRes).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' }),
    );

    G.stage = 'pickFieldReplacement';

    // 3. Replace a card on the front line (Player 2)
    const finalRes = replaceFieldCard(G, 'f-0', G.pendingPlayCard?.resolutionDecision);

    if (finalRes === 'INVALID_MOVE') {
      expect.fail('Unexpected invalid move');
    }

    // BUG 2: Here, it should NOT return WAITING_FOR_INPUT Stage: pickAbilityTarget (Raid)
    // because we finished the raid action.
    expect(finalRes.status).not.toBe('WAITING_FOR_INPUT');
  });

  it('Bug 1: should not prompt for system-raid-movement twice', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-p1',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      abilities: [
        {
          id: 'raid-activation',
          timing: 'onPlayed',
          description: 'Raid: Switch to active. May move to the front line.',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          choices: [
            {
              id: 'move-to-front',
              description: 'Move to the front line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
            },
            {
              id: 'stay-in-energy',
              description: 'Stay in the energy line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [],
            },
          ],
        },
        {
          id: 'on-played-effect',
          timing: 'onPlayed',
          description: 'When Played: Reduce BP',
          actions: [
            {
              type: 'modifyBP',
              amount: -1000,
              target: 'opponentChoice',
              restrictions: { zones: ['frontLine'] },
            },
          ],
        },
      ],
    });
    const opponentUnit = createTestCard({
      gameCardId: 'opp-unit',
      name: 'Opponent Unit',
    });

    // Full energy line (4 units, one will be replaced)
    G.playerField.energyLine.push(
      ...Array.from({ length: 4 }, (_, i) =>
        createTestCard({ gameCardId: `e-${i}`, name: i === 0 ? 'Target Unit' : 'Other Unit' }),
      ),
    );
    G.playerTwoField.frontLine.push(opponentUnit);

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-p1'),
      sourceCardId: 'raid-p1',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    G.playerField.life = [raidCard];

    // 1. Select target, stay on energy line
    resolvePendingAbilityQueue(G, '0');
    const res = orchestrateRaidTarget(G, '0', 'e-0', '0');
    expect([INVALID_MOVE, 'NEEDS_REPLACEMENT']).not.toContain(res);

    // After stay, it should move to system-raid-movement
    expect(res).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    // 2. Select "Stay in energy" choice
    const choiceResult = selectAbilityChoice(
      G,
      'stay-in-energy',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    if (choiceResult === INVALID_MOVE) {
      expect.fail('Unexpected invalid move');
    }
    const nextRes = resolvePendingAbilityQueue(G, '0', choiceResult.initialCount);

    // It should move to the onPlayed effect: modifyBP
    expect(nextRes).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget' }),
    );
    expect(G.activeResolution?.ability?.id).toBe('on-played-effect');
  });

  it('Bug 3: should not have duplicate card in zones after raid', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    G.playerField.energyLine.push(targetCard);
    G.playerField.life = [raidCard];

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // 1. Resolve until target selection
    resolvePendingAbilityQueue(G, '0');

    // 2. Perform raid
    orchestrateRaidTarget(G, '0', 'target-card', '0');

    // 3. Verify state
    // The card should be on the field (raided)
    const onField = G.playerField.energyLine.find((c) => c.gameCardId === 'raid-card');
    expect(onField).toBeDefined();

    // BUG 3: The card should NOT be in the hand (yet, and hopefully never)
    const inHand = G.playerField.hand.find((c) => c.gameCardId === 'raid-card');
    expect(inHand).toBeUndefined();

    // The card should NOT be in life anymore
    const inLife = G.playerField.life.find((c) => c.gameCardId === 'raid-card');
    expect(inLife).toBeUndefined();

    // 4. Resolve finally
    resolvePendingAbilityQueue(G, '0');

    // Card should STILL NOT be in hand (it's on field)
    const inHandFinal = G.playerField.hand.find((c) => c.gameCardId === 'raid-card');
    expect(inHandFinal).toBeUndefined();
  });

  it('resumes a persisted Raid target decision and can still take the card to hand', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    G.playerField.energyLine.push(targetCard);
    G.playerField.life = [raidCard];

    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // 1. Resolve until target selection
    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({ stage: 'pickAbilityTarget' });
    const resumed = JSON.parse(JSON.stringify(G)) as typeof G;

    // This save is already past the activation choice: Skip now means Add to Hand.
    skipPendingAbility(resumed);

    // 3. Verify state
    // The card should be in the hand
    const inHand = resumed.playerField.hand.find((c) => c.gameCardId === 'raid-card');
    expect(inHand).toBeDefined();

    // The card should NOT be on the field
    const onField = resumed.playerField.energyLine.find((c) => c.gameCardId === 'raid-card');
    expect(onField).toBeUndefined();

    // The card should NOT be in life anymore
    const inLife = resumed.playerField.life.find((c) => c.gameCardId === 'raid-card');
    expect(inLife).toBeUndefined();
  });

  it('should move card to sideline when declining a raid trigger', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
    });
    const ability = createOnTriggerRaidAbility('raid-card');

    G.playerField.life = [raidCard];
    G.playerField.energyLine.push(
      createTestCard({ gameCardId: 'target-card', name: 'Target Unit' }),
    );
    G.pendingAbilities.push({
      ability,
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });
    // The public stage is only entered after the resolver produces real Raid targets.
    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({ stage: 'pickAbilityTarget' });
    G.stage = 'pickAbilityTarget';
    expect(G.activeResolution?.validTargets).toContain('target-card');

    expect(declineRaidTrigger(G, '0')).toEqual({ declined: true });
    expect(G.playerField.sidelined.some((c) => c.gameCardId === 'raid-card')).toBe(true);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'raid-card')).toBe(false);
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.activeResolution).toBeUndefined();
  });

  it('should reject declining a non-raid trigger', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card' });
    const ability = {
      id: 'draw-trigger',
      timing: 'onTrigger' as const,
      triggerType: 'draw' as const,
      actions: [{ type: 'draw' as const, count: 1 }],
    };

    G.playerField.life = [source];
    G.pendingAbilities.push({
      ability,
      sourceCardId: 'source-card',
      playerId: '0',
    });
    G.activeResolution = {
      ability,
      sourceCardId: 'source-card',
      playerId: '0',
      actionIndex: 0,
      phase: 'ITERATING_ACTIONS',
    };

    expect(declineRaidTrigger(G, '0')).toBe(INVALID_MOVE);
    expect(G.playerField.life.some((c) => c.gameCardId === 'source-card')).toBe(true);
    expect(G.pendingAbilities).toHaveLength(1);
  });
});

describe('Raid Trigger Full Front Line Bug', () => {
  it('FIX VERIFICATION: should trigger replacement flow when raiding to a full front line', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      abilities: [
        {
          id: 'raid-activation',
          timing: 'onPlayed',
          description: 'Raid: Switch to active. May move to the front line.',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          choices: [
            {
              id: 'move-to-front',
              description: 'Move to the front line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
            },
            {
              id: 'stay-in-energy',
              description: 'Stay in the energy line.',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              actions: [],
            },
          ],
        },
      ],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    // Setup Player 1 field: 4 cards in front line
    for (let i = 0; i < 4; i++) {
      G.playerField.frontLine.push(createTestCard({ gameCardId: `front-${i}` }));
    }
    // Target is in energy line
    G.playerField.energyLine.push(targetCard);

    // Setup pending trigger
    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Raid card is revealed from life
    G.playerField.life = [raidCard];

    // Start resolution
    resolvePendingAbilityQueue(G, '0');

    // Execute the raid via orchestrateRaidTarget.
    // This completes the 'onTrigger' raid action and triggers 'onPlayed' Raid activation.
    // The explicit 'onPlayed' ability calls moveCard('frontLine'), which hits overflow.
    const res = orchestrateRaidTarget(
      G,
      '0',
      'target-card',
      '0',
      G.pendingPlayCard?.resolutionDecision,
    );

    // In our new flow, orchestrateRaidTarget returns the result of triggerAbilities('onPlayed').
    // Since raid-activation has choices, it returns pickAbilityChoice.
    expect(res).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    // Now select move to front line, which will then trigger replacement due to full front line
    const choiceRes = selectAbilityChoice(
      G,
      'move-to-front',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    if (typeof choiceRes === 'string') expect.fail(choiceRes);

    // Drive resolution to hit replacement flow
    const replaceRes = resolvePendingAbilityQueue(G, '0', choiceRes.initialCount);
    expect(replaceRes).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' }),
    );

    expect(G.pendingPlayCard).toBeDefined();
    expect(G.pendingPlayCard?.targetZone).toBe('frontLine');

    // Perform replacement: remove 'front-0'
    replaceFieldCard(G, 'front-0', G.pendingPlayCard?.resolutionDecision);

    // VERIFY: The front line should still have 4 cards (one was replaced)
    expect(G.playerField.frontLine.length).toBe(4);

    // VERIFY: The raided card is now in the front line
    const raidedUnit = G.playerField.frontLine.find((c) => c.gameCardId === 'raid-card');
    expect(raidedUnit).toBeDefined();
    expect(raidedUnit?.isRaided).toBe(true);

    // VERIFY: 'front-0' is in removal
    expect(G.playerField.removal.some((c) => c.gameCardId === 'front-0')).toBe(true);
  });
});

describe('Raid Trigger Validation (Engine Level)', () => {
  it('should NOT queue raid trigger if energy requirement is not met', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-1',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      requiredEnergy: 6,
    });
    // Manually set ability WITHOUT energy condition to simulate missing JSON condition
    raidCard.abilities = [
      {
        id: 'raid-1-trigger',
        timing: 'onTrigger',
        description: 'Raid: Play this card...',
        actions: [
          {
            type: 'raid',
            target: 'choice',
            restrictions: { matchesRaidSource: true, zones: ['frontLine', 'energyLine'] },
          },
        ],
      },
    ];

    G.playerField.energyAvailable = 4; // Less than 6
    G.playerField.life = [raidCard];

    // Triggering should now handle the synthetic energy check
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'raid-1' });

    // EXPECTATION: Should NOT be queued, should be in hand
    expect(G.pendingAbilities.length).toBe(0);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'raid-1')).toBe(true);
  });

  it('should NOT queue raid trigger if NO valid targets exist', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-2',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      requiredEnergy: 0,
    });

    // Mandatory Raid action
    raidCard.abilities = [
      {
        id: 'raid-2-trigger',
        timing: 'onTrigger',
        description: 'Raid...',
        actions: [
          {
            type: 'raid',
            target: 'choice',
            restrictions: { matchesRaidSource: true, zones: ['frontLine', 'energyLine'] },
          },
        ],
      },
    ];

    G.playerField.energyAvailable = 6;
    G.playerField.life = [raidCard];
    G.playerField.frontLine = []; // No valid targets (names won't match)
    G.playerField.energyLine = [];

    // Triggering should now handle target validation
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'raid-2' });

    // EXPECTATION: Should NOT be queued, should be in hand
    expect(G.pendingAbilities.length).toBe(0);
    expect(G.playerField.hand.some((c) => c.gameCardId === 'raid-2')).toBe(true);
  });

  it('should NOT activate "During Your Turn" passives if raided during opponent\'s turn', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid-card',
      name: 'Raid Unit',
      raidTargets: ['Target Unit'],
      abilities: [
        {
          id: 'passive-impact',
          timing: 'duringYourTurn',
          actions: [{ type: 'gainKeyword', keyword: 'impact', count: 1 }],
        },
      ],
    });
    const targetCard = createTestCard({
      gameCardId: 'target-card',
      name: 'Target Unit',
    });

    G.playerField.energyLine.push(targetCard);
    G.playerField.life = [raidCard];

    // RAID TRIGGER: Raider is Player 0, but it will be Player 1's turn
    G.pendingAbilities.push({
      ability: createOnTriggerRaidAbility('raid-card'),
      sourceCardId: 'raid-card',
      playerId: '0',
      costPaid: true,
      defaultDestinationZone: 'hand',
    });

    // Resolve until target selection (setup ActiveResolution)
    resolvePendingAbilityQueue(G, '0');

    // Perform Raid during Player 1's turn
    orchestrateRaidTarget(G, '0', 'target-card', '1');

    const raidedUnit = G.playerField.energyLine.find((c) => c.gameCardId === 'raid-card');
    expect(raidedUnit).toBeDefined();
    // Impact should NOT be active because it's NOT player 0's turn (1 != 0)
    expect(getEffectiveMergedKeywordValue(raidedUnit!, 'impact', G, '1')).toBe(0);

    expect(getEffectiveMergedKeywordValue(raidedUnit!, 'impact', G, '0')).toBeGreaterThan(0);
  });
});
