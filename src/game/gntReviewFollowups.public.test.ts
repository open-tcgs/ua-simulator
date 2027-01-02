import { describe, expect, it } from 'vitest';
import type { Card, CardRestrictions } from '@core-types';
import { createTestCard, GameTestDriver } from './test';
import { checkCardMatch } from './effectResolver/queries/checkCardMatch';
import { chosenCardPropertyMatches } from './effectResolver/queries/cardMatch/evaluators/dynamicReferences';
import { removalCountHandler } from './effectResolver/conditions/removalCount';
import { countDistinctCardNames } from './effectResolver/queries/countDistinctCardNames';
import { matchesRaidEventRestrictions } from './effectResolver/queries/raidEventRestrictions';
import { hasGrantedRaidTargetAbility, isRaidTargetMatch } from './utils/raid';

type Ability = Card['abilities'][number];

function setup() {
  const driver = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  return driver;
}

const intrinsicAlias = (name: string, id = 'alias'): Ability =>
  ({
    id,
    timing: 'continuous',
    conditionalAlias: { name, intrinsic: true },
    actions: [],
  }) as Ability;

const replacement = (name: string, id = 'replace'): Ability =>
  ({ id, timing: 'continuous', nameReplacement: { name, intrinsic: true }, actions: [] }) as Ability;

describe('review follow-ups: conditional alias name checks', () => {
  it('does not revive a static alias hidden by a replacement when comparing chosen-card names', () => {
    const driver = setup();
    const reference = createTestCard({
      gameCardId: 'reference',
      name: 'Reference',
      aliases: ['Shared'],
      abilities: [replacement('Replacement')],
    });
    const candidate = createTestCard({
      gameCardId: 'candidate',
      name: 'Candidate',
      abilities: [intrinsicAlias('Shared')],
    });
    driver.G.playerField.frontLine.push(reference, candidate);
    const context = { G: driver.G, cardOwnerId: '0' };
    expect(chosenCardPropertyMatches(candidate, reference, 'name', context)).toBe(false);
    // Positive control: without the replacement the static alias is shared.
    const plainReference = createTestCard({ gameCardId: 'plain-ref', name: 'Reference', aliases: ['Shared'] });
    driver.G.playerField.frontLine.push(plainReference);
    expect(chosenCardPropertyMatches(candidate, plainReference, 'name', context)).toBe(true);
  });

  it('counts treatedAsNames instead of the printed name in distinct removal counts', () => {
    const driver = setup();
    driver.G.playerField.removal = [
      createTestCard({
        gameCardId: 'treated',
        name: 'A',
        treatedAsNames: ['B'],
        abilities: [intrinsicAlias('C')],
      }),
      createTestCard({ gameCardId: 'plain-b', name: 'B' }),
    ];
    const count = (value: number) =>
      removalCountHandler(
        driver.G,
        { type: 'removalCount', operator: '>=', value, distinctBy: 'name' },
        'source',
        '0',
      );
    // Distinct rule names are B and C.
    expect(count(2)).toBe(true);
    expect(count(3)).toBe(false);
  });

  it('includes an active alias of a treatedAsNames field card in notNamedOnField', () => {
    const driver = setup();
    driver.G.playerField.frontLine.push(
      createTestCard({
        gameCardId: 'treated-field',
        name: 'Printed',
        treatedAsNames: ['A'],
        abilities: [intrinsicAlias('B')],
      }),
    );
    const candidate = createTestCard({ gameCardId: 'candidate-b', name: 'B' });
    const context = { G: driver.G, playerId: '0' };
    expect(checkCardMatch(candidate, { notNamedOnField: true }, context)).toBe(false);
    expect(checkCardMatch(candidate, { notNamedOnField: false }, context)).toBe(true);
  });

  it('honors an explicit name-resolution guard for conditional aliases', () => {
    const driver = setup();
    const card = createTestCard({
      gameCardId: 'guarded',
      name: 'Kagura',
      abilities: [intrinsicAlias('Sadaharu')],
    });
    driver.G.playerField.frontLine.push(card);
    expect(checkCardMatch(card, { name: 'Sadaharu' }, { G: driver.G, playerId: '0' })).toBe(true);
    expect(
      checkCardMatch(
        card,
        { name: 'Sadaharu' },
        { G: driver.G, playerId: '0', effectiveNameGuard: new Set(['guarded']) },
      ),
    ).toBe(false);
  });

  it('matches a Raid event base-name restriction through an intrinsic alias on the base', () => {
    const driver = setup();
    const base = createTestCard({
      gameCardId: 'raid-base',
      name: 'Kagura',
      abilities: [intrinsicAlias('Sadaharu')],
    });
    const top = createTestCard({
      gameCardId: 'raid-top',
      name: 'Top',
      isRaided: true,
      raidedCard: 'raid-base',
      cardsUnder: [base],
    });
    driver.G.playerField.frontLine.push(top);
    expect(matchesRaidEventRestrictions(top, { raidBaseName: 'Sadaharu' }, driver.G)).toBe(true);
    expect(matchesRaidEventRestrictions(top, { raidBaseName: 'Kagura' }, driver.G)).toBe(true);
    expect(matchesRaidEventRestrictions(top, { raidBaseName: 'Shinpachi' }, driver.G)).toBe(false);
  });
});

describe('review follow-ups: distinct field names', () => {
  function field(cards: Card[]) {
    const driver = setup();
    driver.G.playerField.frontLine.push(...cards);
    return driver;
  }

  it('treats exact-name objects like string names', () => {
    const driver = field([
      createTestCard({ gameCardId: 'aliased', name: 'A', abilities: [intrinsicAlias('B')] }),
    ]);
    const cards = driver.G.playerField.frontLine;
    expect(countDistinctCardNames(driver.G, cards, { name: 'B' }, '0')).toBe(1);
    expect(
      countDistinctCardNames(driver.G, cards, { name: { type: 'exact', value: 'B' } }, '0'),
    ).toBe(1);
  });

  it('drops static aliases when a replacement restores the printed name', () => {
    const plain = createTestCard({ gameCardId: 'plain', name: 'A', aliases: ['B'] });
    const before = field([plain]);
    expect(countDistinctCardNames(before.G, before.G.playerField.frontLine, { name: ['A', 'B'] }, '0')).toBe(2);

    const replaced = createTestCard({
      gameCardId: 'replaced',
      name: 'A',
      aliases: ['B'],
      abilities: [replacement('A')],
    });
    const after = field([replaced]);
    expect(countDistinctCardNames(after.G, after.G.playerField.frontLine, { name: ['A', 'B'] }, '0')).toBe(1);
  });
});

describe('review follow-ups: Raid permission sources', () => {
  const grant = (restrictions: CardRestrictions) =>
    createTestCard({
      gameCardId: 'grant-base',
      name: 'Sadaharu',
      raidTargets: [],
      abilities: [
        {
          id: 'grant',
          timing: 'continuous',
          actions: [{ type: 'replacementEffect', effectType: 'raidTarget', restrictions }],
        },
      ],
    });
  const raidKeyword = { raid: { name: 'raid' as const, value: 1 } };

  it('rejects a nameless Raid source descriptor instead of throwing', () => {
    const descriptor = { raidTargets: ['Different Base'], keywords: raidKeyword } as never;
    expect(() =>
      isRaidTargetMatch(descriptor, grant({ affinity: 'Yorozuya', hasRaid: true })),
    ).not.toThrow();
    expect(isRaidTargetMatch(descriptor, grant({ affinity: 'Yorozuya', hasRaid: true }))).toBe(false);
  });

  it('uses the live replacement name for Raid grants when no effectiveName callback is supplied', () => {
    const driver = setup();
    const source = createTestCard({
      gameCardId: 'raid-source',
      name: 'Original',
      affinities: 'Yorozuya',
      keywords: raidKeyword,
      raidTargets: ['Somewhere'],
      abilities: [replacement('Replacement')],
    });
    driver.G.playerField.hand.push(source);
    const target = grant({ name: 'Replacement', hasRaid: true });
    driver.G.playerField.frontLine.push(target);
    expect(hasGrantedRaidTargetAbility(target, source, { G: driver.G, playerId: '0' })).toBe(true);
    const printedTarget = grant({ name: 'Original', hasRaid: true });
    expect(hasGrantedRaidTargetAbility(printedTarget, source, { G: driver.G, playerId: '0' })).toBe(
      false,
    );
  });
});
