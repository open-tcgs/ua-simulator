import { getPrintedAbilities } from '../../../selectors/cardDefinitionResolver';
import { embeddedTestCard } from '../../../test/factories';
import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { describe, it, expect } from 'vitest';
import { produce } from 'immer';
import { createTestGameState, createTestCard, createTestField } from '../../../test/factories';
import { collectTriggerCandidates } from './collectTriggerCandidates';

describe('collectTriggerCandidates', () => {
  it('should collect cards from relevant zones', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const card = createTestCard({ gameCardId: 'c1' });
    G.playerField.frontLine = [card];

    const candidates = collectTriggerCandidates(G, 'onPlayed', { playerId: '0' });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].card.gameCardId).toBe('c1');
    expect(candidates[0].pId).toBe('0');
  });

  it('should inject source card if not in scanned zones', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const card = createTestCard({ gameCardId: 'c1' });

    const candidates = collectTriggerCandidates(
      G,
      'onTrigger',
      { playerId: '0', sourceCardId: 'c1' },
      [card],
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0].card.gameCardId).toBe('c1');
  });

  it('should handle opponent cards', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const card = createTestCard({ gameCardId: 'c2' });
    G.playerTwoField.frontLine = [card];

    const candidates = collectTriggerCandidates(G, 'onPlayed', { playerId: '0' });

    expect(candidates.some((c) => c.pId === '1' && c.card.gameCardId === 'c2')).toBe(true);
  });

  it('should inject triggering card if not in scanned zones', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const card = createTestCard({ gameCardId: 'c1' });
    // Card is in hand, which is not scanned for onTrigger
    G.playerField.hand = [card];

    const candidates = collectTriggerCandidates(G, 'onTrigger', {
      playerId: '0',
      triggeringCardId: 'c1',
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].card.gameCardId).toBe('c1');
  });

  it('should scan the active player hand for onCombatBegin only', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const activeHandCard = createTestCard({ gameCardId: 'active-hand' });
    const opponentHandCard = createTestCard({ gameCardId: 'opponent-hand' });
    G.playerField.hand = [activeHandCard];
    G.playerTwoField.hand = [opponentHandCard];

    const candidates = collectTriggerCandidates(G, 'onCombatBegin', { playerId: '0' });

    expect(candidates.map((candidate) => candidate.card.gameCardId)).toEqual(['active-hand']);
    expect(candidates.every((candidate) => candidate.pId === '0')).toBe(true);
  });

  it('scans only the turn player for onMainPhaseStart', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const own = createTestCard({
      gameCardId: 'main-start-own',
      abilities: [{ id: 'main-start-own-ability', timing: 'onMainPhaseStart', actions: [] }],
    });
    const opponent = createTestCard({
      gameCardId: 'main-start-opponent',
      abilities: [{ id: 'main-start-opponent-ability', timing: 'onMainPhaseStart', actions: [] }],
    });
    G.playerField.frontLine = [own];
    G.playerTwoField.frontLine = [opponent];

    const candidates = collectTriggerCandidates(G, 'onMainPhaseStart', { playerId: '0' });

    expect(candidates.map((candidate) => candidate.card.gameCardId)).toEqual(['main-start-own']);
    expect(candidates.every((candidate) => candidate.pId === '0')).toBe(true);
  });

  it('injects only the exact card that entered removal', () => {
    const moved = createTestCard({
      gameCardId: 'removed-trigger',
      abilities: [{ id: 'removed-response', timing: 'onRemoved', actions: [] }],
    });
    const duplicate = createTestCard({
      gameCardId: 'same-name-duplicate',
      name: moved.name,
      abilities: [{ id: 'duplicate-response', timing: 'onRemoved', actions: [] }],
    });
    const G = createTestGameState({
      playerField: createTestField({ removal: [moved, duplicate] }),
      playerTwoField: createTestField(),
    });

    const candidates = collectTriggerCandidates(G, 'onRemoved', {
      playerId: '0',
      triggeringCardId: moved.gameCardId,
      previousZone: 'hand',
      destinationZone: 'removal',
    });

    expect(candidates.map((candidate) => candidate.card.gameCardId)).toEqual([moved.gameCardId]);
  });

  it('should collect matching delayed ability field effects as trigger candidates', () => {
    const delayedAbility = {
      id: 'delayed-draw',
      timing: 'onCombatPhaseEnd' as const,
      actions: [{ type: 'draw' as const, count: 1 }],
    };
    const eventCard = createTestCard({
      gameCardId: 'delayed-event',
      type: 'event',
      abilities: [delayedAbility],
    });
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
      fieldEffects: [
        {
          type: 'delayedAbility',
          timing: 'onCombatPhaseEnd',
          abilityId: delayedAbility.id,
          ability: delayedAbility,
          sourceCard: eventCard,
          sourceCardId: eventCard.gameCardId,
          playerId: '0',
          duration: 'turn',
        },
      ],
    });

    const candidates = collectTriggerCandidates(G, 'onCombatPhaseEnd', { playerId: '0' });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].pId).toBe('0');
    expect(candidates[0].card.gameCardId).toBe('delayed-event');
    expect(getPrintedAbilities(candidates[0].card).map((ability) => ability.id)).toEqual(['delayed-draw']);
  });

  it('collects a hand card that declares triggerZones for the timing', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const observer = createTestCard({
      gameCardId: 'hand-observer',
      abilities: [
        {
          id: 'hand-onAttackEnd',
          timing: 'onAttackEnd',
          triggerZones: ['hand'],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.hand = [observer];

    const candidates = collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' });
    expect(candidates.map((c) => c.card.gameCardId)).toContain('hand-observer');
  });

  it('does not collect a hand card without triggerZones for onAttackEnd', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const handCard = createTestCard({
      gameCardId: 'plain-hand',
      abilities: [
        {
          id: 'field-onAttackEnd',
          timing: 'onAttackEnd',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.hand = [handCard];

    const candidates = collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' });
    expect(candidates.map((c) => c.card.gameCardId)).not.toContain('plain-hand');
  });

  it('collects sidelined and deck cards that declare those triggerZones', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const sidelined = createTestCard({
      gameCardId: 'sideline-observer',
      abilities: [
        {
          id: 'sideline-onAttackEnd',
          timing: 'onAttackEnd',
          triggerZones: ['sidelined'],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const deck = createTestCard({
      gameCardId: 'deck-observer',
      tempAbilities: [
        {
          id: 'deck-onAttackEnd',
          timing: 'onAttackEnd',
          triggerZones: ['deck'],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.sidelined = [sidelined];
    G.playerField.deck = [deck];

    const ids = collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' }).map(
      (c) => c.card.gameCardId,
    );
    expect(ids).toEqual(expect.arrayContaining(['sideline-observer', 'deck-observer']));
  });

  it('does not duplicate a card already in the timing-global scan', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const fieldCard = createTestCard({
      gameCardId: 'already-scanned',
      abilities: [
        {
          id: 'onCombatBegin-hand',
          timing: 'onCombatBegin',
          triggerZones: ['hand'],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.hand = [fieldCard];

    const candidates = collectTriggerCandidates(G, 'onCombatBegin', { playerId: '0' });
    expect(candidates.filter((c) => c.card.gameCardId === 'already-scanned')).toHaveLength(1);
  });

  it('rescans changed supplemental trigger abilities and returns a writable draft card', () => {
    const G = createTestGameState({
      playerField: createTestField(),
      playerTwoField: createTestField(),
    });
    const card = createTestCard({ gameCardId: 'draft-hand', tempAbilities: [] });
    G.playerField.hand = [card];

    const next = produce(G, (draft) => {
      const handCard = draft.playerField.hand[0];
      if (!handCard) throw new Error('expected draft hand card');
      const tempAbilities = handCard.tempAbilities;
      if (!tempAbilities) throw new Error('expected temp abilities');
      tempAbilities.push({
        id: 'draft-hand-trigger',
        timing: 'onAttackEnd',
        triggerZones: ['hand'],
        actions: [{ type: 'draw', count: 1 }],
      });
      const candidates = collectTriggerCandidates(draft, 'onAttackEnd', { playerId: '0' });
      expect(candidates).toHaveLength(1);
      embeddedTestCard(candidates[0].card).name = 'mutated-through-live-candidate';
    });

    expect(resolveCardDefinition(next.playerField.hand[0]).name).toBe('mutated-through-live-candidate');
  });

  it('caches frozen permanent trigger metadata while keeping temporary abilities live', () => {
    const permanentAbility = {
      id: 'frozen-trigger',
      timing: 'onAttackEnd' as const,
      triggerZones: ['hand' as const],
      actions: [{ type: 'draw' as const, count: 1 }],
    };
    Object.freeze(permanentAbility.triggerZones);
    Object.freeze(permanentAbility);
    const tempAbilities = [] as NonNullable<ReturnType<typeof createTestCard>['tempAbilities']>;
    const permanentAbilities = [permanentAbility];
    Object.freeze(permanentAbilities);
    const card = createTestCard({
      gameCardId: 'frozen-trigger-card',
      abilities: permanentAbilities,
      tempAbilities,
    });
    Object.freeze(card.cardsUnder);
    Object.freeze(card);
    const hand = [card];
    Object.freeze(hand);
    const G = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    expect(collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' })).toHaveLength(1);
    expect(collectTriggerCandidates(G, 'onTurnEnd', { playerId: '0' })).toHaveLength(0);
    tempAbilities.push({
      id: 'temporary-trigger',
      timing: 'onTurnEnd',
      triggerZones: ['hand'],
      actions: [{ type: 'draw', count: 1 }],
    });
    expect(collectTriggerCandidates(G, 'onTurnEnd', { playerId: '0' })).toHaveLength(1);
    tempAbilities.pop();
    expect(collectTriggerCandidates(G, 'onTurnEnd', { playerId: '0' })).toHaveLength(0);
  });

  it('does not cache inherited trigger-zone accessors', () => {
    let triggerZones: ('hand' | 'deck')[] = ['hand'];
    const ability = Object.create({
      get triggerZones() {
        return triggerZones;
      },
    });
    Object.assign(ability, {
      id: 'inherited-trigger',
      timing: 'onAttackEnd',
      actions: [{ type: 'draw', count: 1 }],
    });
    Object.freeze(ability);
    const abilities = [ability];
    Object.freeze(abilities);
    const card = createTestCard({ gameCardId: 'inherited-trigger-card', abilities });
    Object.freeze(card.cardsUnder);
    Object.freeze(card);
    const hand = [card];
    Object.freeze(hand);
    const G = createTestGameState({
      playerField: createTestField({ hand }),
      playerTwoField: createTestField(),
    });

    expect(collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' })).toHaveLength(1);
    triggerZones = ['deck'];
    expect(collectTriggerCandidates(G, 'onAttackEnd', { playerId: '0' })).toHaveLength(0);
  });
});
