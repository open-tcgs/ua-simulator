import { createNativeInstance } from '../../types/card/nativeInstance';
import { projectLegacyCard } from '../../types/card/legacyCompatibility';
import { withCardDefinitions } from '../selectors/cardDefinitionResolver';
import { projectResolvedCardAttributes } from './projectLegacyResolvedAttributes';
import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { embeddedTestCard } from '../test/factories';
import { expect, it } from 'vitest';
import type { GameState } from '../../types/gameState/state';
import type { ResolvedCardAttribute } from '../../types/gameState/fieldEffects/resolvedCardAttribute';
import { FieldEffectSchema } from '../../types/gameState/fieldEffects';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { getEffectiveEnergyGeneration } from '../effectResolver/queries/getEffectiveEnergyGeneration';
import { getEffectiveRequiredEnergy } from '../effectResolver/queries/getEffectiveRequiredEnergy';
import { getActiveProtectionRulesForTarget } from '../effectResolver/queries/isTargetProtected';
import { matchesBpReference } from '../effectResolver/queries/matchesBpReference';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';
import { getPower, getPowerBreakdown } from '../effectResolver/queries/getPower';
import { processEndOfTurn } from '../moves/end';
import { createTestCard, createTestGameState } from '../test/factories';
import { projectLegacyResolvedAttributes } from './projectLegacyResolvedAttributes';

const source = {
  type: 'resolvedCardAttribute',
  targetCardId: 'producer',
  sourceCardId: 'departed-source',
  sourceAbilityId: 'resolved-ability',
  playerId: '0',
} as const;

const effects: ResolvedCardAttribute[] = [
  { ...source, attribute: 'bp', amount: -1000, duration: 'turn' },
  { ...source, attribute: 'bp', amount: 2000, duration: 'untilStartOfNextTurn' },
  { ...source, attribute: 'energyGeneration', amount: 1, duration: 'turn' },
  { ...source, attribute: 'energyGeneration', amount: 2, duration: 'permanent' },
  { ...source, attribute: 'energyGeneration', amount: 3, duration: 'untilStartOfNextTurn' },
];

function savedGame(tempBP: number): GameState {
  const G = createTestGameState();
  G.playerField.energyLine = [
    createTestCard({
      gameCardId: 'producer',
      power: 3000,
      tempBP,
      tempBPEffects: [{ amount: 500, duration: 'untilStartOfNextTurn' }],
      energyGeneration: 3,
      tempEnergyGeneration: 1,
    }),
  ];
  G.fieldEffects.push(
    {
      type: 'modifyEnergyGeneration',
      value: 1,
      targetRestrictions: { cardId: ['producer'] },
      sourceCardId: 'legacy-source',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
    },
    ...effects.map((effect) => FieldEffectSchema.parse(effect)),
  );
  return JSON.parse(JSON.stringify(G));
}

it.each([0, 500, 1000])(
  'preserves the saved BP scalar %i and applies each new record once',
  (tempBP) => {
    const candidate = savedGame(tempBP);
    const serialized = JSON.stringify(candidate);
    const projected = projectLegacyResolvedAttributes(candidate);
    const [card] = candidate.playerField.energyLine;
    const [legacyCard] = projected.playerField.energyLine;

    expect(getPowerBreakdown(card, candidate)).toMatchObject({
      printed: 3000,
      resolved: tempBP + 1000,
      value: 4000 + tempBP,
    });
    expect(getPower(legacyCard, projected)).toBe(4000 + tempBP);
    expect(legacyCard.tempBPEffects).toEqual([
      { amount: 500, duration: 'untilStartOfNextTurn' },
      { amount: 2000, duration: 'untilStartOfNextTurn', sourcePlayerId: '0' },
    ]);
    expect(resolveCardDefinition(card).energyGeneration).toBe(3);
    expect(resolveCardDefinition(legacyCard).energyGeneration).toBe(5);
    expect(getEffectiveEnergyGeneration(candidate, card, '0')).toBe(11);
    expect(getEffectiveEnergyGeneration(projected, legacyCard, '0')).toBe(11);
    expect(matchesRestrictions(card, { energyGenerationMax: 4 }, { G: candidate })).toBe(false);
    expect(matchesRestrictions(card, { baseEnergyGenerationMax: 3 }, { G: candidate })).toBe(true);
    expect(matchesRestrictions(card, { baseEnergyGenerationMax: 2 }, { G: candidate })).toBe(false);
    expect(matchesRestrictions(card, { energyGenerationMax: 5 }, { G: candidate })).toBe(true);
    expect(matchesRestrictions(legacyCard, { energyGenerationMax: 5 }, { G: projected })).toBe(
      true,
    );
    expect(projected.fieldEffects.some((effect) => effect.type === 'resolvedCardAttribute')).toBe(
      false,
    );
    expect(projectLegacyResolvedAttributes(projected)).toBe(projected);
    expect(JSON.stringify(candidate)).toBe(serialized);
  },
);

it('matches legacy movement cleanup and the later rebuild of retained BP entries', () => {
  const candidate = savedGame(500);
  const legacy = projectLegacyResolvedAttributes(candidate);
  for (const G of [candidate, legacy]) {
    moveCard(G, 'producer', 'sidelined');
    const [departed] = G.playerField.sidelined;
    expect(getPower(departed, G)).toBe(3000);
    expect(getEffectiveEnergyGeneration(G, departed, '0')).toBe(9);

    moveCard(G, 'producer', 'energyLine');
    expect(getPower(G.playerField.energyLine[0], G)).toBe(3000);
    processEndOfTurn(G.playerField, G.playerTwoField, G, '0', '1');
    expect(getPower(G.playerField.energyLine[0], G)).toBe(5000);
  }
  expect(projectLegacyResolvedAttributes(candidate)).toEqual(legacy);
});

it('keeps a saved BP reference frozen while live modifiers change and expire', () => {
  const G = savedGame(0);
  const [card] = G.playerField.energyLine;
  const reference = {
    cardId: card.gameCardId,
    ownerId: '0',
    originalZone: 'energyLine',
    unmodifiedBp: 3000,
    resolvedBp: 4000,
    decidedModifierIds: [],
    complete: true,
  };
  const matches = () =>
    matchesBpReference(G, card, reference, { bpMin: 4000, bpMax: 4000 }, '0', 'source');
  expect(getPower(card, G)).toBe(4000);
  expect(matches()).toBe(true);
  G.fieldEffects.push({ ...source, attribute: 'bp', amount: 500, duration: 'turn' });
  expect(getPower(card, G)).toBe(4500);
  expect(matches()).toBe(true);
  G.fieldEffects.push({ ...source, attribute: 'bp', amount: -1000, duration: 'turn' });
  expect(getPower(card, G)).toBe(3500);
  expect(matches()).toBe(true);
  moveCard(G, card.gameCardId, 'sidelined');
  expect(matches()).toBe(true);
  processEndOfTurn(G.playerField, G.playerTwoField, G, '0', '1');
  expect(matches()).toBe(true);
});

it.each([0, 500])(
  'matches legacy numeric selectors against stored values with %i legacy BP',
  (legacyBp) => {
    const candidate = savedGame(legacyBp);
    const [card] = candidate.playerField.energyLine;
    embeddedTestCard(card).requiredEnergy = 3;
    candidate.fieldEffects.push(
      {
        type: 'modifyRequiredEnergy',
        value: 1,
        playerId: '0',
        sourceCardId: 'legacy-source',
        duration: 'turn',
        targetRestrictions: { bpMax: 3999 },
      },
      {
        type: 'modifyEnergyGeneration',
        value: 2,
        playerId: '0',
        sourceCardId: 'legacy-source',
        duration: 'turn',
        targetRestrictions: { energyGenerationMax: 4 },
      },
      {
        type: 'modifyEnergyGeneration',
        value: 1,
        playerId: '0',
        sourceCardId: 'legacy-source',
        duration: 'turn',
        targetRestrictions: { bpMin: 4000 + legacyBp, energyGenerationMax: 5 },
      },
    );
    const legacy = projectLegacyResolvedAttributes(candidate);
    const [legacyCard] = legacy.playerField.energyLine;
    expect(getEffectiveRequiredEnergy(legacy, legacyCard, '0')).toBe(3);
    expect(getEffectiveRequiredEnergy(candidate, card, '0')).toBe(3);
    expect(getEffectiveEnergyGeneration(legacy, legacyCard, '0')).toBe(12);
    expect(getEffectiveEnergyGeneration(candidate, card, '0')).toBe(12);
  },
);

it('keeps loaded snapshot protection selectors on the same stored BP basis', () => {
  const candidate = savedGame(0);
  const [card] = candidate.playerField.energyLine;
  candidate.fieldEffects.push({
    type: 'targetingProtection',
    targetRestrictions: { cardId: [card.gameCardId], bpMin: 4000 },
    protection: [{ actions: ['choose'], sourceOwner: 'opponent' }],
    sourceCardId: 'legacy-source',
    playerId: '0',
    duration: 'turn',
  });
  const legacy = projectLegacyResolvedAttributes(candidate);
  const rules = getActiveProtectionRulesForTarget(legacy, legacy.playerField.energyLine[0]);
  expect(rules).toHaveLength(1);
  expect(getActiveProtectionRulesForTarget(candidate, card)).toEqual(rules);
});

it('uses permanent generation for matching in native and legacy views', () => {
  const G = savedGame(0);
  const definition = embeddedTestCard(G.playerField.energyLine[0]);
  definition.tempEnergyGeneration = 0;
  const card = createNativeInstance(definition, 'producer');
  G.playerField.energyLine = [card];
  G.fieldEffects = [
    { ...source, attribute: 'energyGeneration', amount: 2, duration: 'permanent' },
    {
      type: 'modifyEnergyGeneration',
      value: 2,
      targetRestrictions: { energyGenerationMax: 4 },
      sourceCardId: 'legacy-source',
      playerId: '0',
      duration: 'turn',
    },
  ];
  withCardDefinitions(
    () => definition,
    () => {
      const local = projectResolvedCardAttributes(G, card);
      expect(matchesRestrictions(local, { energyGenerationMax: 4 })).toBe(false);
      expect(getEffectiveEnergyGeneration(G, card, '0')).toBe(5);
      const view: GameState = JSON.parse(JSON.stringify(projectLegacyResolvedAttributes(G)));
      const [visible] = view.playerField.energyLine;
      expect(getEffectiveEnergyGeneration(view, visible, '0')).toBe(5);
      expect(
        projectLegacyCard(
          visible,
          () => definition,
          () => undefined,
        ).energyGeneration,
      ).toBe(5);
      expect(definition.energyGeneration).toBe(3);
      expect(card).not.toHaveProperty('energyGeneration');
    },
  );
});

it('matches the saved type and BP even when the revealed card is an event', () => {
  const definition = createTestCard({ gameCardId: 'reveal', type: 'event', power: 0 });
  const G = createTestGameState();
  const reference = {
    cardId: 'reveal',
    ownerId: '0',
    originalZone: 'hand',
    effectiveType: 'character' as const,
    unmodifiedBp: 4000,
    resolvedBp: 4000,
    decidedModifierIds: [],
    complete: true,
  };
  withCardDefinitions(
    () => definition,
    () => {
      for (const card of [definition, createNativeInstance(definition, 'reveal')]) {
        expect(
          matchesBpReference(
            G,
            card,
            reference,
            { type: 'character', bpMin: 4000 },
            '0',
            'source',
          ),
        ).toBe(true);
        expect(matchesBpReference(G, card, reference, { type: 'event' }, '0', 'source')).toBe(
          false,
        );
      }
    },
  );
});
