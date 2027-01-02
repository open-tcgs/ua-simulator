import { describe, expect, it } from 'vitest';
import type { Card, CardRestrictions } from '@core-types';
import { createTestCard } from './test/factories';
import { isRaidTargetMatch } from './utils/raid';
import { BaseCardDefinitionSchema as CardSchema } from '../types/card/schemas';

function permission(restrictions?: CardRestrictions, extra: Record<string, unknown> = {}) {
  return {
    id: 'raid-target-permission',
    timing: 'continuous' as const,
    actions: [
      {
        type: 'replacementEffect' as const,
        effectType: 'raidTarget' as const,
        ...(restrictions ? { restrictions } : {}),
        ...extra,
      },
    ],
  };
}

function base(abilities: Card['abilities'], overrides: Partial<Card> = {}) {
  return createTestCard({
    gameCardId: 'base',
    name: 'Sadaharu',
    raidTargets: [],
    abilities,
    ...overrides,
  });
}

function raider(overrides: Partial<Card> = {}) {
  return createTestCard({
    gameCardId: 'raider',
    name: 'Sakata Gintoki',
    affinities: 'Yorozuya',
    raidTargets: ['Sakata Gintoki'],
    keywords: { raid: { name: 'raid', value: 1 } },
    ...overrides,
  });
}

const sadaharu: CardRestrictions = { affinity: 'Yorozuya', hasRaid: true };

describe('raidTarget permission restrictions (GNT/1-091 Sadaharu)', () => {
  it('lets a [Yorozuya] Raid card Raid onto Sadaharu', () => {
    expect(isRaidTargetMatch(raider(), base([permission(sadaharu)]))).toBe(true);
  });

  it('matches a [Yorozuya] label among several affinities, ignoring case and brackets', () => {
    expect(
      isRaidTargetMatch(raider({ affinities: '[Shinsengumi], [yorozuya]' }), base([permission(sadaharu)])),
    ).toBe(true);
  });

  it('rejects a Raid card without [Yorozuya] affinity', () => {
    const hijikata = raider({
      name: 'Hijikata Toushirou',
      affinities: 'Shinsengumi',
      raidTargets: ['Hijikata Toushirou'],
    });
    expect(isRaidTargetMatch(hijikata, base([permission(sadaharu)]))).toBe(false);
  });

  it('rejects a partial affinity label', () => {
    expect(isRaidTargetMatch(raider({ affinities: 'Yorozuya Family' }), base([permission(sadaharu)]))).toBe(
      false,
    );
  });

  it('rejects a [Yorozuya] card without printed Raid', () => {
    const plain = raider({ raidTargets: [], keywords: {} });
    expect(isRaidTargetMatch(plain, base([permission(sadaharu)]))).toBe(false);
  });

  it('still lets a non-[Yorozuya] Raid card Raid through its own printed target', () => {
    const printed = raider({ name: 'Other', affinities: 'Shinsengumi', raidTargets: ['Sadaharu'] });
    expect(isRaidTargetMatch(printed, base([permission(sadaharu)]))).toBe(true);
  });

  it('enforces the KMR-1-078 type restriction', () => {
    const kmr: CardRestrictions = { type: 'character', name: { type: 'regex', value: 'DEN-O' } };
    const character = raider({ name: 'KAMEN RIDER DEN-O SWORD FORM', raidTargets: ['X'] });
    const event = raider({ name: 'KAMEN RIDER DEN-O EVENT', type: 'event', raidTargets: ['X'] });
    const target = base([permission(kmr)], { name: 'KAMEN RIDER DEN-O PLAT FORM' });
    expect(isRaidTargetMatch(character, target)).toBe(true);
    expect(isRaidTargetMatch(event, target)).toBe(false);
  });

  it('enforces notAffinity, excludeName, color and anyOf restrictions', () => {
    const target = (restrictions: CardRestrictions) => base([permission(restrictions)]);
    expect(isRaidTargetMatch(raider(), target({ notAffinity: 'Yorozuya', hasRaid: true }))).toBe(false);
    expect(isRaidTargetMatch(raider(), target({ excludeName: 'Sakata Gintoki', hasRaid: true }))).toBe(
      false,
    );
    expect(isRaidTargetMatch(raider({ color: 'red' }), target({ color: ['red'], hasRaid: true }))).toBe(
      true,
    );
    expect(isRaidTargetMatch(raider({ color: 'red' }), target({ color: ['blue'], hasRaid: true }))).toBe(
      false,
    );
    expect(
      isRaidTargetMatch(
        raider(),
        target({ anyOf: [{ affinity: 'Shinsengumi' }, { affinity: 'Yorozuya' }], hasRaid: true }),
      ),
    ).toBe(true);
  });

  it('enforces restrictions on a granted permission nested in gainAbility', () => {
    const granted = {
      id: 'granted-raid-target',
      timing: 'continuous' as const,
      actions: [
        {
          type: 'gainAbility' as const,
          target: 'self' as const,
          grantedAbility: {
            id: 'granted-raid-target-inner',
            timing: 'continuous' as const,
            actions: [
              {
                type: 'replacementEffect' as const,
                effectType: 'raidTarget' as const,
                restrictions: sadaharu,
              },
            ],
          },
        },
      ],
    } as unknown as Card['abilities'][number];
    const hijikata = raider({ name: 'Hijikata Toushirou', affinities: 'Shinsengumi', raidTargets: ['H'] });
    expect(isRaidTargetMatch(raider(), base([granted]))).toBe(true);
    expect(isRaidTargetMatch(hijikata, base([granted]))).toBe(false);
  });

  it('checks printed attributes of a definition-only Raid source', () => {
    const definition = { ...raider(), gameCardId: undefined } as unknown as Card;
    delete (definition as { gameCardId?: string }).gameCardId;
    expect(isRaidTargetMatch(definition, base([permission(sadaharu)]))).toBe(true);
    const other = { ...definition, affinities: 'Shinsengumi' } as Card;
    expect(isRaidTargetMatch(other, base([permission(sadaharu)]))).toBe(false);
  });

  it('keeps existing name and hasRaid permissions unchanged', () => {
    const bcv: CardRestrictions = { name: 'Asta', hasRaid: true };
    const asta = raider({ name: 'Asta', raidTargets: ['Yuno'] });
    const notAsta = raider({ name: 'Yuno', raidTargets: ['Asta'] });
    expect(isRaidTargetMatch(asta, base([permission(bcv)], { name: 'Liebe' }))).toBe(true);
    expect(isRaidTargetMatch(notAsta, base([permission(bcv)], { name: 'Liebe' }))).toBe(false);
    const anyRaid = raider({ name: 'Anyone', raidTargets: ['Someone'] });
    expect(isRaidTargetMatch(anyRaid, base([permission({ hasRaid: true })]))).toBe(true);
    expect(isRaidTargetMatch(anyRaid, base([permission()]))).toBe(true);
  });
});

describe('raidTarget permission restriction validation', () => {
  const card = (restrictions: Record<string, unknown>, nested = false) => {
    const { visibility, ...definition } = createTestCard({
      name: 'Sadaharu',
      abilities: nested
        ? [
            {
              id: 'grant',
              timing: 'continuous',
              actions: [
                {
                  type: 'gainAbility',
                  target: 'choice',
                  grantedAbility: {
                    id: 'granted',
                    timing: 'continuous',
                    actions: [{ type: 'replacementEffect', effectType: 'raidTarget', restrictions }],
                  },
                },
              ],
            } as unknown as Card['abilities'][number],
          ]
        : [permission(restrictions as CardRestrictions)],
    });
    void visibility;
    return definition;
  };

  it.each([
    { affinity: 'Yorozuya', hasRaid: true },
    { name: 'Asta', hasRaid: true },
    { name: ['Gurren', 'Gurren Lagann'], hasRaid: true },
    { type: 'character', name: { type: 'regex', value: 'DEN-O' } },
    { hasRaid: true },
    { anyOf: [{ affinity: 'Yorozuya' }, { color: ['red'] }] },
  ])('accepts supported restrictions %j', (restrictions) => {
    expect(CardSchema.safeParse(card(restrictions)).success).toBe(true);
    expect(CardSchema.safeParse(card(restrictions, true)).success).toBe(true);
  });

  it.each([
    { maxSelection: 1 },
    { minSelection: 1 },
    { uniqueProperty: 'name' },
    { ignoreAp: true },
    { canRaid: true },
    { matchesRaidSource: true },
    { affinity: 'Yorozuya', selectionStatSumMax: { stat: 'currentBp', value: 1 } },
    { anyOf: [{ affinity: 'Yorozuya' }, { maxSelection: 1 }] },
  ])('rejects unsupported restrictions %j during card validation', (restrictions) => {
    expect(CardSchema.safeParse(card(restrictions)).success).toBe(false);
    expect(CardSchema.safeParse(card(restrictions, true)).success).toBe(false);
  });

  it('does not restrict other replacement effects that use selection fields', () => {
    const { visibility, ...other } = createTestCard({
      abilities: [
        {
          id: 'other',
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'cannotBlock',
              restrictions: { maxSelection: 1 },
            },
          ],
        } as unknown as Card['abilities'][number],
      ],
    });
    void visibility;
    expect(CardSchema.safeParse(other).success).toBe(true);
  });
});
