import { describe, it, expect } from 'vitest';
import { bpMinHandler } from './bpMin';
import { createTestCard, createTestGameState } from '../../test/factories';

describe('bpMinHandler', () => {
  it('should return true if card BP is exactly bpMin', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 5000 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '0')).toBe(true);
  });

  it('should return true if card BP is greater than bpMin', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 6000 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '0')).toBe(true);
  });

  it('should return false if card BP is less than bpMin', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 4500 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '0')).toBe(false);
  });

  it('should include tempBP in the check', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 3000, tempBP: 2000 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '0')).toBe(true);
  });

  it('should work symmetrically for Player 2', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 5000 });
    G.playerTwoField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '1')).toBe(true);
  });

  it('honors an explicit <= operator at and above the threshold', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 4000 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', operator: '<=', value: 4000 }, 'source', '0')).toBe(
      true,
    );

    source.power = 5000;
    expect(bpMinHandler(G, { type: 'bpMin', operator: '<=', value: 4000 }, 'source', '0')).toBe(
      false,
    );
  });

  it('preserves >= behavior when the operator is explicit or omitted', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 5000 });
    G.playerField.frontLine[0] = source;

    expect(bpMinHandler(G, { type: 'bpMin', operator: '>=', value: 5000 }, 'source', '0')).toBe(
      true,
    );
    expect(bpMinHandler(G, { type: 'bpMin', value: 5000 }, 'source', '0')).toBe(true);
  });

  it('uses an accepted saved BP reference instead of the source card BP', () => {
    const G = createTestGameState({
      activeResolution: {
        savedBpReferences: {
          'fixtureDL-revealed-bp': {
            cardId: 'revealed',
            ownerId: '0',
            originalZone: 'hand',
            unmodifiedBp: 3000,
            resolvedBp: 4000,
            decidedModifierIds: ['crusch:reference'],
            complete: false,
          },
        },
      },
    });
    const source = createTestCard({ gameCardId: 'source', power: 3000 });
    G.playerField.hand = [source];

    expect(
      bpMinHandler(
        G,
        { type: 'bpMin', value: 4000, savedBpReferenceKey: 'fixtureDL-revealed-bp' },
        'source',
        '0',
      ),
    ).toBe(true);
    expect(source.power).toBe(3000);
  });

  it('uses the declined saved BP reference without changing the real BP', () => {
    const G = createTestGameState({
      activeResolution: {
        savedBpReferences: {
          'fixtureDL-revealed-bp': {
            cardId: 'revealed',
            ownerId: '0',
            originalZone: 'hand',
            unmodifiedBp: 3000,
            resolvedBp: 3000,
            decidedModifierIds: ['crusch:reference'],
            complete: false,
          },
        },
      },
    });
    const source = createTestCard({ gameCardId: 'source', power: 3000 });
    G.playerField.hand = [source];

    expect(
      bpMinHandler(
        G,
        { type: 'bpMin', value: 4000, savedBpReferenceKey: 'fixtureDL-revealed-bp' },
        'source',
        '0',
      ),
    ).toBe(false);
    expect(source.power).toBe(3000);
  });

  it('fails closed when a saved BP reference is missing', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', power: 5000 });
    G.playerField.hand = [source];

    expect(
      bpMinHandler(
        G,
        { type: 'bpMin', value: 4000, savedBpReferenceKey: 'missing' },
        'source',
        '0',
      ),
    ).toBe(false);
  });
});
