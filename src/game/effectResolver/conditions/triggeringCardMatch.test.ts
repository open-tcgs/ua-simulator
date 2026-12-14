import { CardCondition } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { triggeringCardMatchHandler } from './triggeringCardMatch';
import { triggeringCardIsSourceHandler } from './triggeringCardIsSource';

describe('triggeringCardMatchHandler', () => {
  it('matches restrictions against the card that caused the trigger', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'triggering-card', name: 'Char Kyonagi' }),
    ];
    const condition: CardCondition = {
      type: 'triggeringCardMatch',
      restrictions: { name: ['Chihiro Rokuhira', 'Char Kyonagi'] },
    };

    expect(
      triggeringCardMatchHandler(G, condition, 'source-card', '0', {
        playerId: '0',
        triggeringCardId: 'triggering-card',
      }),
    ).toBe(true);
  });

  it('returns false when there is no triggering card in context', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'triggeringCardMatch',
      restrictions: { name: 'Char Kyonagi' },
    };

    expect(triggeringCardMatchHandler(G, condition, 'source-card', '0', { playerId: '0' })).toBe(
      false,
    );
  });

  it('matches the declared attacking player after the exact attacker leaves play', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggeringCardMatch', attackingPlayer: 'self' };
    const context = {
      playerId: '1',
      turnPlayerId: '0',
      triggeringCardId: 'departed-attacker',
      attackerCardId: 'departed-attacker',
    };

    expect(triggeringCardMatchHandler(G, condition, 'observer', '1', context)).toBe(true);
    expect(triggeringCardMatchHandler(G, condition, 'observer', '0', context)).toBe(false);
    expect(
      triggeringCardMatchHandler(G, condition, 'observer', '1', {
        ...context,
        attackerCardId: undefined,
      }),
    ).toBe(false);
    expect(
      triggeringCardMatchHandler(G, condition, 'observer', '1', {
        ...context,
        attackerCardId: 'wrong-attacker',
      }),
    ).toBe(false);
    expect(
      triggeringCardMatchHandler(
        G,
        { ...condition, restrictions: { name: 'Named Ally' } },
        'observer',
        '1',
        context,
      ),
    ).toBe(false);
  });

  it('still checks authored restrictions independently of the attacking player', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'ally', name: 'Named Ally' })];
    const context = { playerId: '1', triggeringCardId: 'ally', attackerCardId: 'ally' };
    const condition: CardCondition = {
      type: 'triggeringCardMatch',
      attackingPlayer: 'self',
      restrictions: { name: 'Named Ally' },
    };

    expect(triggeringCardMatchHandler(G, condition, 'observer', '1', context)).toBe(true);
    expect(
      triggeringCardMatchHandler(
        G,
        { ...condition, restrictions: { name: 'Another Name' } },
        'observer',
        '1',
        context,
      ),
    ).toBe(false);
  });
});

describe('triggeringCardIsSourceHandler', () => {
  it('matches only when the triggering card is the evaluated source instance', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggeringCardIsSource' };

    expect(
      triggeringCardIsSourceHandler(G, condition, 'source-card', '0', {
        playerId: '0',
        triggeringCardId: 'source-card',
      }),
    ).toBe(true);
    expect(
      triggeringCardIsSourceHandler(G, condition, 'source-card', '0', {
        playerId: '0',
        triggeringCardId: 'other-card',
      }),
    ).toBe(false);
  });
});
