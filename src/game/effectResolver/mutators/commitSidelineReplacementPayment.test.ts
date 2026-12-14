import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { getSidelineReplacementPaymentCard } from '../queries/sidelineReplacementPayment';
import { commitSidelineReplacementPayment } from './commitSidelineReplacementPayment';

describe('sideline replacement payment', () => {
  it('moves the exact source provider and rejects a different instance', () => {
    const provider = createTestCard({ gameCardId: 'ace', name: 'Ace' });
    const other = createTestCard({ gameCardId: 'other-ace', name: 'Ace' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [provider], energyLine: [other] }),
    });

    expect(getSidelineReplacementPaymentCard(G, 'ace', '0', 'source', 'other-ace')).toBeUndefined();
    expect(commitSidelineReplacementPayment(G, 'ace', '0', 'source', 'other-ace')).toBe(false);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['ace']);
    expect(G.playerField.sidelined).toHaveLength(0);

    expect(commitSidelineReplacementPayment(G, 'ace', '0', 'source', 'ace')).toBe(true);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['ace']);
  });

  it('pays with the exact direct Raid base and preserves unrelated attachments', () => {
    const base = createTestCard({ gameCardId: 'base', name: 'Raid Base' });
    const attachment = createTestCard({ gameCardId: 'attachment', name: 'Attachment' });
    const deeper = createTestCard({ gameCardId: 'deeper', name: 'Raid Base' });
    const provider = createTestCard({
      gameCardId: 'blaze',
      isRaided: true,
      raidedCard: 'base',
      restForDuration: 2,
      cardsUnder: [attachment, base, deeper],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [provider] }) });

    expect(
      getSidelineReplacementPaymentCard(G, 'blaze', '0', 'raidBase', 'deeper'),
    ).toBeUndefined();
    expect(commitSidelineReplacementPayment(G, 'blaze', '0', 'raidBase', 'base')).toBe(true);

    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['blaze']);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['base']);
    expect(provider.isRaided).toBe(false);
    expect(provider.raidedCard).toBeUndefined();
    expect(provider.restForDuration).toBe(2);
    expect(provider.cardsUnder?.map((card) => card.gameCardId)).toEqual(['attachment', 'deeper']);
  });

  it('does not pay a protected base and leaves the Raid link unchanged', () => {
    const base = createTestCard({
      gameCardId: 'base',
      abilities: [
        {
          id: 'base-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            { actions: ['sideline'], sourceOwner: 'any', enforcement: { mode: 'block' } },
          ],
        },
      ],
    });
    const provider = createTestCard({
      gameCardId: 'blaze',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [provider] }) });

    expect(commitSidelineReplacementPayment(G, 'blaze', '0', 'raidBase', 'base')).toBe(false);
    expect(provider.isRaided).toBe(true);
    expect(provider.raidedCard).toBe('base');
    expect(provider.cardsUnder?.map((card) => card.gameCardId)).toEqual(['base']);
    expect(G.playerField.sidelined).toHaveLength(0);
  });
});
