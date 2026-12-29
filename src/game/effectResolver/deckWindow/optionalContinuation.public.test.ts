import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../../test';
import { CardAbilitySchema } from '../../../types/actions/schemas';

describe('optional continuation after a final deck window', () => {
  it.each([true, false])('commits the play before choosing a follow-up (%s)', async (use) => {
    const d = new GameTestDriver(undefined, {
      playerField: createTestField({ deck: [], hand: [] }),
    });
    d.setTurn('0').setLife('0', 4).setLife('1', 4).updateAvailableAp('0', 3);
    const ability = CardAbilitySchema.parse({
      timing: 'activateMain',
      id: 'look',
      resolveActionsBeforeChoice: true,
      minChoices: 0,
      maxChoices: 1,
      actions: [
        { type: 'lookAtTopDeck', lookId: 'two', count: 2, visibility: 'look' },
        {
          type: 'playLookedCards',
          lookId: 'two',
          selectionMin: 0,
          selectionMax: 1,
          playState: 'resting',
        },
        {
          type: 'placeRemainingLookedCards',
          lookId: 'two',
          destination: 'bottom',
          orderMode: 'chooseOrder',
        },
      ],
      choices: [
        {
          id: 'boost',
          description: 'Gain 500 BP',
          conditions: [
            {
              type: 'cardExists',
              restrictions: { name: 'Arrival', targetField: 'self', zones: ['frontLine'] },
            },
          ],
          actions: [{ type: 'modifyBP', amount: 500, target: 'self', duration: 'turn' }],
        },
      ],
    });
    d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
    for (const id of ['tail', 'bottom', 'play']) {
      d.addCard(createTestCard({ name: id === 'play' ? 'Arrival' : id }), { id, zone: 'deck' });
    }
    await d.activateMainAbility('source');
    await d.resolveLookedCardPlay('two', 'play', 'frontLine', { remainderOrder: ['bottom'] });
    expect(d.isInZone('play', 'frontLine', '0')).toBe(true);
    expect(d.stage).toBe('pickAbilityChoice');
    await d.pickChoice(use ? 'boost' : 'finish-choice-selection');
    expect(d.findCard('source')?.tempBP).toBe(use ? 500 : 0);
    expect(d.field('0').deck.map((card) => card.gameCardId)).toEqual(['bottom', 'tail']);
    expect(d.findCard('play')?.restForDuration).toBe(1);
    expect(d.stage).toBe('main');
  });
});
