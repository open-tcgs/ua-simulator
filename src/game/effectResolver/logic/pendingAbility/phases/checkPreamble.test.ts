import { CardAbility, PendingAbility } from '@core-types';
import { ResolutionResult } from '../../../types';
import { describe, it, expect, vi } from 'vitest';
import { handleCheckPreamble } from './checkPreamble';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import * as preamble from '../../checkAbilityPreamble';
import * as preValidation from '../../triggerAbility/preValidation';

describe('handleCheckPreamble', () => {
  it('should transition to AWAITING_OPTIONAL_CONFIRM if preambleChecked is true', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
      preambleChecked: true,
    };

    handleCheckPreamble(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });

  it('should transition to AWAITING_OPTIONAL_CONFIRM if preamble passes', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };

    const spy = vi.spyOn(preamble, 'checkAbilityPreamble').mockReturnValue(true);

    handleCheckPreamble(G, pending, '0', 0);

    expect(spy).toHaveBeenCalled();
    expect(pending.preambleChecked).toBe(true);
    expect(G.activeResolution.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });

  it('should finish current and return void if preamble fails', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };
    G.pendingAbilities = [pending];

    vi.spyOn(preamble, 'checkAbilityPreamble').mockReturnValue(false);

    handleCheckPreamble(G, pending, '0', 0);

    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toEqual([]);
  });

  it('should return ResolutionResult if preamble returns WAITING_FOR_INPUT', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };

    const mockResult: ResolutionResult = {
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'resolveAbilities',
    };
    vi.spyOn(preamble, 'checkAbilityPreamble').mockReturnValue(mockResult);

    const result = handleCheckPreamble(G, pending, '0', 0);

    expect(result).toEqual(mockResult);
    expect(pending.preambleChecked).toBeUndefined(); // Should NOT be checked yet
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE'); // Should NOT have transitioned
  });

  it('should not pay an already-paid interactive cost again during preamble', () => {
    vi.restoreAllMocks();
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE', targets: [] };
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-2', type: 'character' })];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onAttack',
        cost: { placeFromHandToSideline: true },
        actions: [],
      },
      costPaid: true,
    };

    handleCheckPreamble(G, pending, '0', 0);

    expect(G.playerField.hand.map((c) => c.gameCardId)).toEqual(['hand-2']);
    expect(pending.preambleChecked).toBe(true);
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });

  it('does not spend a cost-free optional return limit while opening its decision', () => {
    vi.restoreAllMocks();
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'optional-return',
        timing: 'onAttack',
        optional: true,
        oncePerTurn: true,
        actions: [
          {
            type: 'moveToZone',
            target: 'choice',
            destinationZone: 'hand',
            restrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
          },
        ],
      },
    };

    handleCheckPreamble(G, pending, '0', 0);
    expect(pending.preambleChecked).toBe(true);
    expect(G.turnHistory.usedAbilities).not.toContain(pending.ability.id);
  });

  it('should not fail OPT validation for a costed ability that was already marked when the cost was paid', () => {
    vi.restoreAllMocks();
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE', targets: [] };
    G.turnHistory.usedAbilities = ['a1'];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'activateMain',
        oncePerTurn: true,
        cost: { placeFromHandToSideline: true },
        actions: [],
      },
      costPaid: true,
    };

    handleCheckPreamble(G, pending, '0', 0);

    expect(pending.preambleChecked).toBe(true);
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });

  it.each(['oncePerTurn', 'namedOPT'] as const)(
    'rejects an unpaid optional ability whose %s use was spent while it was queued',
    (limit) => {
      vi.restoreAllMocks();
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source' });
      G.playerField.frontLine = [source];
      G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
      const ability: CardAbility = {
        id: 'queued-ability',
        timing: 'onAttack',
        optional: true,
        cost: { resting: true },
        actions: [{ type: 'draw', count: 1 }],
        ...(limit === 'oncePerTurn' ? { oncePerTurn: true } : { namedOPT: 'shared-use' }),
      };
      if (limit === 'oncePerTurn') {
        G.turnHistory.usedAbilities = [ability.id];
      } else {
        G.turnHistory.usedNamedAbilities = ['0:shared-use'];
      }
      const pending: PendingAbility = { playerId: '0', sourceCardId: source.gameCardId, ability };
      G.pendingAbilities = [pending];

      handleCheckPreamble(G, pending, '0', 0);

      expect(G.pendingAbilities).toHaveLength(0);
      expect(G.activeResolution).toBeUndefined();
    },
  );

  it.each(['onAttack', 'onAttackEnd'] as const)(
    'validates an optional %s swap without spending its use until target confirmation',
    (timing) => {
      vi.restoreAllMocks();
      const source = createTestCard({ gameCardId: 'swap-source' });
      const G = createTestGameState();
      G.playerField.energyLine = [source];
      G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
      const pending: PendingAbility = {
        playerId: '0',
        sourceCardId: source.gameCardId,
        ability: {
          id: `${timing}-swap`,
          timing,
          optional: true,
          oncePerTurn: true,
          actions: [{ type: 'swap', target: 'choice', restrictions: { maxSelection: 1 } }],
        },
      };

      handleCheckPreamble(G, pending, '0', 0);
      expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
      expect(G.turnHistory.usedAbilities).not.toContain(pending.ability.id);

      // Simulate a later attack after confirming the first swap, with the source eligible again.
      G.turnHistory.usedAbilities.push(pending.ability.id);
      G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
      G.pendingAbilities = [{ ...pending, preambleChecked: undefined }];
      handleCheckPreamble(G, G.pendingAbilities[0], '0', 0);
      expect(G.pendingAbilities).toHaveLength(0);
    },
  );

  it('rechecks deferred combat-life Raid prevalidation only when its selected group resolves', () => {
    vi.restoreAllMocks();
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'life-raid' });
    G.resolution = [source];
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: source.gameCardId,
      ability: { id: 'raid-trigger', timing: 'onTrigger', actions: [{ type: 'raid' }] },
      lifeTriggerWindow: {
        batchId: 'life-trigger-1',
        snapshotPreamble: true,
        deferPreValidation: true,
      },
    };
    G.pendingAbilities = [pending];
    const validationSpy = vi.spyOn(preValidation, 'runPreValidation').mockReturnValue({
      valid: false,
      handled: true,
    });

    handleCheckPreamble(G, pending, '0', 0);

    expect(validationSpy).toHaveBeenCalledWith(G, source, pending.ability, '0', 'onTrigger');
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toEqual([]);
  });

  it('allows post-cost sidelined self by appending sidelined to triggerZones in preamble check', () => {
    vi.restoreAllMocks();
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      costPaid: true,
      ability: {
        id: 'self-retire-ability',
        timing: 'activateMain',
        cost: { sidelineSelf: true },
        actions: [],
      },
    };
    G.pendingAbilities = [pending];

    let checkedAbility: CardAbility | undefined;
    vi.spyOn(preamble, 'checkAbilityPreamble').mockImplementation((_g, ability) => {
      checkedAbility = ability;
      return true;
    });

    handleCheckPreamble(G, pending, '0', 0);

    expect(checkedAbility).toBeDefined();
    expect(checkedAbility!.triggerZones).toContain('sidelined');
    expect(checkedAbility!.triggerZones).toContain('frontLine');
    expect(G.activeResolution.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });
});
