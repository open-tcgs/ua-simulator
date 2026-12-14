import { describe, it, expect } from 'vitest';
import { isRaidTargetMatch } from './raid';
import { createTestCard, createTestGameState } from '../test/factories';

describe('isRaidTargetMatch', () => {
  it('matches by name', () => {
    const raidCard = createTestCard({ raidTargets: ['Shinji Ikari'] });
    const targetCard = createTestCard({ name: 'Shinji Ikari', raidTargets: [] });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches by structured affinity restriction', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Holy Swords' }],
    });
    const targetCard = createTestCard({
      type: 'character',
      affinities: 'Order of the Black Knights/Four Holy Swords',
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('supports mixed name and affinity raid target clauses', () => {
    const raidCard = createTestCard({
      raidTargets: ['Kyoshiro Tohdoh'],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Holy Swords' }],
    });
    const namedTarget = createTestCard({ name: 'Kyoshiro Tohdoh', raidTargets: [] });
    const affinityTarget = createTestCard({
      affinities: 'Order of the Black Knights/Four Holy Swords',
      raidTargets: [],
    });
    const unrelatedTarget = createTestCard({
      name: 'Unrelated',
      affinities: 'KMF',
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, namedTarget)).toBe(true);
    expect(isRaidTargetMatch(raidCard, affinityTarget)).toBe(true);
    expect(isRaidTargetMatch(raidCard, unrelatedTarget)).toBe(false);
  });

  it('rejects structured affinity targets when the target card has Raid of its own', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Holy Swords' }],
    });
    const targetCard = createTestCard({
      affinities: 'Four Holy Swords',
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Order of the Black Knights' }],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the matching card is already raided without stepped raid targets', () => {
    const raidCard = createTestCard({ raidTargets: ['Shinji Ikari'] });
    const targetCard = createTestCard({
      name: 'Shinji Ikari',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('matches when the matching card is already raided and matches steppedRaidTargets', () => {
    const raidCard = createTestCard({
      raidTargets: ['Simon', 'Kamina'],
      steppedRaidTargets: ['Lagann', 'Gurren'],
    });
    const targetCard = createTestCard({
      name: 'Lagann',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches when steppedRaidTargets is specified in keywords.raid', () => {
    const raidCard = createTestCard({
      raidTargets: ['Simon'],
      keywords: {
        raid: {
          name: 'raid',
          value: 1,
          steppedRaidTargets: ['Lagann'],
        },
      },
    });
    const targetCard = createTestCard({
      name: 'Lagann',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('only permits explicitly stepped Raid sources to target raided cards', () => {
    const raidCard = createTestCard({
      raidTargets: ['Simon'],
      keywords: {
        raid: { name: 'raid', value: 1, onlySteppedRaid: true, steppedRaidTargets: ['Lagann'] },
      },
    });
    expect(isRaidTargetMatch(raidCard, createTestCard({ name: 'Simon', raidTargets: [] }))).toBe(
      false,
    );
    expect(isRaidTargetMatch(raidCard, createTestCard({ name: 'Lagann' }))).toBe(false);
  });

  it('requires the stepped Raid target to have been played this turn when configured', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      keywords: {
        raid: {
          name: 'raid',
          value: 1,
          onlySteppedRaid: true,
          steppedRaidTargets: ['Lagann'],
          steppedRaidTargetNotRaidedThisTurn: true,
        },
      },
    });
    const target = createTestCard({ name: 'Lagann', gameCardId: 'lagann', isRaided: true });
    const G = createTestGameState();
    expect(isRaidTargetMatch(raidCard, target, { G, playerId: '0' })).toBe(true);
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: 'lagann',
      zone: 'frontLine',
      playerId: '0',
      cardType: 'character',
    });
    expect(isRaidTargetMatch(raidCard, target, { G, playerId: '0' })).toBe(false);
  });

  it('does not let a granted Raid target bypass onlySteppedRaid', () => {
    const raidCard = createTestCard({
      raidTargets: ['Simon'],
      keywords: {
        raid: { name: 'raid', value: 1, onlySteppedRaid: true, steppedRaidTargets: ['Lagann'] },
      },
    });
    const target = createTestCard({
      name: 'Other Character',
      tempAbilities: [
        {
          id: 'grant-raid-target',
          timing: 'continuous',
          description: 'Raid cards can perform Raid on this character.',
          actions: [{ type: 'replacementEffect', effectType: 'raidTarget' }],
        },
      ],
    });
    expect(isRaidTargetMatch(raidCard, target)).toBe(false);
  });

  it('fails when the matching card is already raided and does not match steppedRaidTargets', () => {
    const raidCard = createTestCard({
      raidTargets: ['Simon'],
      steppedRaidTargets: ['Lagann'],
    });
    const targetCard = createTestCard({
      name: 'Gurren',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the matching card has raid targets of its own', () => {
    const raidCard = createTestCard({ raidTargets: ['Shinji Ikari'] });
    const targetCard = createTestCard({
      name: 'Shinji Ikari',
      raidTargets: ['SomeName'],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the name does not match', () => {
    const raidCard = createTestCard({ raidTargets: ['Shinji Ikari'] });
    const targetCard = createTestCard({ name: 'Rei Ayanami', raidTargets: [] });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('matches a color and required-energy raid criteria phrase', () => {
    const raidCard = createTestCard({
      raidTargets: ['Purple character with 4 or less required energy'],
    });
    const targetCard = createTestCard({
      type: 'character',
      color: 'purple',
      requiredEnergy: 4,
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches a non-Raid target with a temporary raid-target grant', () => {
    const raidCard = createTestCard({ raidTargets: ['Shinji Ikari'] });
    const targetCard = createTestCard({
      name: 'Different Character',
      raidTargets: [],
      tempAbilities: [
        {
          id: 'granted-raid-target',
          timing: 'continuous',
          description: 'Your character cards with Raid can perform Raid on this character.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
            },
          ],
        },
      ],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches a target with raid-target replacement and name restrictions', () => {
    const matchingRaidCard = createTestCard({ name: 'Gurren', raidTargets: ['Kamina'] });
    const nonMatchingRaidCard = createTestCard({ name: 'Kittan', raidTargets: ['Kamina'] });
    const targetCard = createTestCard({
      name: 'Rossiu',
      raidTargets: [],
      abilities: [
        {
          id: 'rossiu-raid-target',
          timing: 'continuous',
          description: 'Gurren and Gurren Lagann can raid onto this card.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              restrictions: {
                name: ['Gurren', 'Gurren Lagann'],
                hasRaid: true,
              },
            },
          ],
        },
      ],
    });

    expect(isRaidTargetMatch(matchingRaidCard, targetCard)).toBe(true);
    expect(isRaidTargetMatch(nonMatchingRaidCard, targetCard)).toBe(false);
  });

  it('evaluates conditions when context is provided', () => {
    const raidCard = createTestCard({ name: 'Gurren', raidTargets: ['Kamina'] });
    const targetCard = createTestCard({
      gameCardId: 'rossiu-1',
      name: 'Rossiu',
      raidTargets: [],
      abilities: [
        {
          id: 'rossiu-raid-target',
          timing: 'continuous',
          description: 'If no Kamina on field, Gurren can raid.',
          conditions: [
            {
              type: 'cardExists',
              operator: '==',
              count: 0,
              restrictions: {
                name: 'Kamina',
                zones: ['frontLine', 'energyLine'],
                targetField: 'self',
              },
            },
          ],
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              restrictions: {
                name: 'Gurren',
              },
            },
          ],
        },
      ],
    });

    // Without context: condition cannot be verified, fails
    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);

    // With context, no Kamina on field -> passes
    const G = createTestGameState({ playerId: '0' });
    G.playerField.frontLine = [targetCard];

    expect(isRaidTargetMatch(raidCard, targetCard, { G, playerId: '0' })).toBe(true);

    // With context, Kamina on field -> fails
    const kamina = createTestCard({ name: 'Kamina', gameCardId: 'kamina-1' });
    G.playerField.frontLine.push(kamina);
    expect(isRaidTargetMatch(raidCard, targetCard, { G, playerId: '0' })).toBe(false);
  });

  it('rejects criteria raid targets when color or required energy does not match', () => {
    const raidCard = createTestCard({
      raidTargets: ['Purple character with 4 or less required energy'],
    });

    expect(
      isRaidTargetMatch(
        raidCard,
        createTestCard({ type: 'character', color: 'red', requiredEnergy: 4, raidTargets: [] }),
      ),
    ).toBe(false);
    expect(
      isRaidTargetMatch(
        raidCard,
        createTestCard({ type: 'character', color: 'purple', requiredEnergy: 5, raidTargets: [] }),
      ),
    ).toBe(false);
  });

  it('fails when the raid source is undefined or has no targets', () => {
    const targetCard = createTestCard({ name: 'Shinji Ikari', raidTargets: [] });

    expect(isRaidTargetMatch(undefined, targetCard)).toBe(false);
    expect(isRaidTargetMatch(createTestCard({ raidTargets: [] }), targetCard)).toBe(false);
  });

  it('allows matching Raid cards to raid onto a target with raidTarget replacement and restrictions', () => {
    const liebe = createTestCard({
      name: 'Liebe',
      abilities: [
        {
          id: 'liebe-raid-target',
          timing: 'continuous',
          description: 'Your <Asta> cards with [Raid] can perform Raid on this character.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              restrictions: {
                name: 'Asta',
                hasRaid: true,
              },
            },
          ],
        },
      ],
    });

    const astaRaid = createTestCard({
      name: 'Asta',
      raidTargets: ['Asta'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const astaNoRaid = createTestCard({
      name: 'Asta',
      raidTargets: [],
    });
    const yunoRaid = createTestCard({
      name: 'Yuno',
      raidTargets: ['Yuno'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });

    expect(isRaidTargetMatch(astaRaid, liebe)).toBe(true);
    expect(isRaidTargetMatch(astaNoRaid, liebe)).toBe(false);
    expect(isRaidTargetMatch(yunoRaid, liebe)).toBe(false);
  });

  it('supports raidTarget replacement wrapped in self-targeted gainAbility', () => {
    const targetWithNestedAbility = createTestCard({
      name: 'NestedTarget',
      abilities: [
        {
          id: 'nested-raid-target',
          timing: 'continuous',
          description: 'Your character cards with [Raid] can perform Raid on this character.',
          actions: [
            {
              type: 'gainAbility',
              target: 'self',
              grantedAbility: {
                id: 'granted-raid-target',
                timing: 'continuous',
                actions: [
                  {
                    type: 'replacementEffect',
                    effectType: 'raidTarget',
                    restrictions: {
                      hasRaid: true,
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const raidCard = createTestCard({
      name: 'Anyone',
      raidTargets: ['Anyone'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const nonRaidCard = createTestCard({
      name: 'Anyone',
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, targetWithNestedAbility)).toBe(true);
    expect(isRaidTargetMatch(nonRaidCard, targetWithNestedAbility)).toBe(false);
  });

  it('scopes trigger-only raidTarget replacements to onTrigger raids', () => {
    const triggerOnlyTarget = createTestCard({
      name: 'Nagumo',
      abilities: [
        {
          id: 'nagumo-trigger-only-raid-target',
          timing: 'continuous',
          description:
            'Your character cards with [Raid] can perform Raid on this character with their trigger abilities.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              activationMatcher: {
                timing: 'onTrigger',
              },
            },
          ],
        },
      ],
    });

    const taroRaid = createTestCard({
      name: 'Taro Sakamoto',
      raidTargets: ['Taro Sakamoto'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const nagumoRaid = createTestCard({
      name: 'Nagumo',
      raidTargets: ['Nagumo'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });

    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget)).toBe(false);
    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget, { timing: 'activateMain' })).toBe(false);
    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget, { timing: 'onTrigger' })).toBe(true);
    expect(isRaidTargetMatch(nagumoRaid, triggerOnlyTarget)).toBe(true);
  });
});
