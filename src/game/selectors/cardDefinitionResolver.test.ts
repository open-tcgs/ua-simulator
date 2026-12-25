import { describe, expect, it } from 'vitest';
import { instantiateCardDefinition } from '../../types/card/runtime';
import { copyBaseAbilitiesHandler } from '../actions/copyBaseAbilities';
import { gainAbilityHandler } from '../actions/gainAbility';
import { recordResolvedAbilityGrant } from '../effectResolver/mutators/resolvedAbilityGrants';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';
import {
  findPrintedAbilityById,
  getPrintedAbilities,
  resolveCardDefinition,
  resolveDefinitionAbility,
} from './cardDefinitionResolver';
import { findCardAbilityById, getAllAbilities, getGrantedAbilities } from './cardRuntime';

describe('card definition and ability resolution', () => {
  it('resolves a catalog entry by card number or keeps the embedded definition', () => {
    const card = createTestCard({ cardNumber: 'DEF-001', name: 'Embedded' });
    const definition = createTestCard({ cardNumber: 'DEF-001', name: 'Catalog' });
    const catalog = new Map([[definition.cardNumber, definition]]);

    expect(resolveCardDefinition(card)).toBe(card);
    expect(resolveCardDefinition(card, (id) => catalog.get(id))).toBe(definition);
    expect(resolveCardDefinition(card, () => undefined)).toBe(card);
  });

  it('matches authored abilities to the existing instance IDs, including index fallbacks', () => {
    const printed = createTestAbility({ id: 'printed-with-hyphens' });
    const unnamed = createTestAbility({ id: '' });
    const definition = createTestCard({ abilities: [printed, unnamed] });
    const card = instantiateCardDefinition(definition, 'instance-with-hyphens');

    expect(card.abilities.map(({ id }) => id)).toEqual([
      'printed-with-hyphens-instance-with-hyphens',
      'ability-1-instance-with-hyphens',
    ]);
    for (const ability of card.abilities) {
      expect(findPrintedAbilityById(card, ability.id)).toBe(ability);
      expect(resolveDefinitionAbility(definition, card.gameCardId, ability.id)).toEqual(ability);
    }
    expect(resolveDefinitionAbility(definition, card.gameCardId, 'wrong-instance')).toBeUndefined();
    expect(definition.abilities).toEqual([printed, unnamed]);
  });

  it('preserves stored IDs, action references, and printed-before-granted lookup order', () => {
    const printed = createTestAbility({
      id: 'legacy-id',
      actions: [{ type: 'draw', count: 1 }],
    });
    const temporary = createTestAbility({ id: 'temporary-id', duration: 'turn' });
    const card = createTestCard({
      abilities: [printed],
      tempAbilities: [temporary],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });
    for (const id of ['legacy-id', 'temporary-id', 'resolved-id']) {
      recordResolvedAbilityGrant(G, createTestAbility({ id, duration: 'turn' }), {
        targetCardId: card.gameCardId,
        sourceCardId: 'granting-card',
        playerId: '0',
      });
    }

    const serialized = JSON.stringify(G);
    expect(getPrintedAbilities(card)).toBe(card.abilities);
    expect(findCardAbilityById(card, 'legacy-id', G)).toBe(printed);
    expect(findCardAbilityById(card, 'legacy-id', G)?.actions[0]).toBe(printed.actions[0]);
    expect(findCardAbilityById(card, 'temporary-id', G)).toBe(temporary);
    expect(findCardAbilityById(card, 'resolved-id', G)).toMatchObject({ duration: 'turn' });
    expect(findCardAbilityById(card, 'resolved-id')).toBeUndefined();
    expect(findPrintedAbilityById(card, 'resolved-id')).toBeUndefined();
    expect(getAllAbilities(card, G).map(({ id }) => id)).toEqual([
      'legacy-id',
      'temporary-id',
      'legacy-id',
      'temporary-id',
      'resolved-id',
    ]);
    expect(JSON.stringify(G)).toBe(serialized);
  });

  it('resolves generated grant and copy IDs while keeping both out of printed reads', () => {
    const recipient = createTestCard({ gameCardId: 'recipient', name: 'Recipient' });
    const donor = createTestCard({
      gameCardId: 'donor',
      name: 'Donor',
      abilities: [createTestAbility({ id: 'donor-main', timing: 'activateMain' })],
      tempAbilities: [createTestAbility({ id: 'donor-temp', timing: 'activateMain' })],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [recipient, donor] }),
    });
    expect(
      gainAbilityHandler(
        G,
        {
          type: 'gainAbility',
          target: 'choice',
          chosenTargets: [recipient.gameCardId],
          grantedAbility: createTestAbility({ id: 'grant' }),
        },
        donor.gameCardId,
        '0',
      ),
    ).toBe(1);
    expect(
      copyBaseAbilitiesHandler(
        G,
        {
          type: 'copyBaseAbilities',
          source: 'matchingCards',
          sourceRestrictions: { sameLine: true, excludeName: 'Recipient' },
          timings: ['activateMain'],
          duration: 'turn',
        },
        recipient.gameCardId,
        '0',
        0,
      ),
    ).toBe(1);

    const [grant, copy] = getGrantedAbilities(recipient, G);
    expect(copy.id).toBe('recipient-copied-donor-donor-main');
    expect(findCardAbilityById(recipient, grant.id, G)).toEqual(grant);
    expect(findCardAbilityById(recipient, copy.id, G)).toEqual(copy);
    expect(getPrintedAbilities(recipient)).toEqual([]);
  });
});
