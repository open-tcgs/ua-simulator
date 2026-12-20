import { describe, it, expect } from 'vitest';
import { isRaidTargetMatch } from './raid';
import { createTestCard, createTestGameState } from '../test/factories';

describe('isRaidTargetMatch', () => {
  it('matches by name', () => {
    const raidCard = createTestCard({ raidTargets: ['Pilot One'] });
    const targetCard = createTestCard({ name: 'Pilot One', raidTargets: [] });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches by structured affinity restriction', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Sample Weapons' }],
    });
    const targetCard = createTestCard({
      type: 'character',
      affinities: 'Order of the Silver Guard/Four Sample Weapons',
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('supports mixed name and affinity raid target clauses', () => {
    const raidCard = createTestCard({
      raidTargets: ['SampleCS SampleCT'],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Sample Weapons' }],
    });
    const namedTarget = createTestCard({ name: 'SampleCS SampleCT', raidTargets: [] });
    const affinityTarget = createTestCard({
      affinities: 'Order of the Silver Guard/Four Sample Weapons',
      raidTargets: [],
    });
    const unrelatedTarget = createTestCard({
      name: 'Unrelated',
      affinities: 'MECH',
      raidTargets: [],
    });

    expect(isRaidTargetMatch(raidCard, namedTarget)).toBe(true);
    expect(isRaidTargetMatch(raidCard, affinityTarget)).toBe(true);
    expect(isRaidTargetMatch(raidCard, unrelatedTarget)).toBe(false);
  });

  it('rejects structured affinity targets when the target card has Raid of its own', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Four Sample Weapons' }],
    });
    const targetCard = createTestCard({
      affinities: 'Four Sample Weapons',
      raidTargets: [],
      raidTargetRestrictions: [{ type: 'character', affinity: 'Order of the Silver Guard' }],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the matching card is already raided without stepped raid targets', () => {
    const raidCard = createTestCard({ raidTargets: ['Pilot One'] });
    const targetCard = createTestCard({
      name: 'Pilot One',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('matches when the matching card is already raided and matches steppedRaidTargets', () => {
    const raidCard = createTestCard({
      raidTargets: ['SampleEK', 'SampleCC'],
      steppedRaidTargets: ['SampleBF', 'SampleBE'],
    });
    const targetCard = createTestCard({
      name: 'SampleBF',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('matches when steppedRaidTargets is specified in keywords.raid', () => {
    const raidCard = createTestCard({
      raidTargets: ['SampleEK'],
      keywords: {
        raid: {
          name: 'raid',
          value: 1,
          steppedRaidTargets: ['SampleBF'],
        },
      },
    });
    const targetCard = createTestCard({
      name: 'SampleBF',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(true);
  });

  it('only permits explicitly stepped Raid sources to target raided cards', () => {
    const raidCard = createTestCard({
      raidTargets: ['SampleEK'],
      keywords: {
        raid: { name: 'raid', value: 1, onlySteppedRaid: true, steppedRaidTargets: ['SampleBF'] },
      },
    });
    expect(isRaidTargetMatch(raidCard, createTestCard({ name: 'SampleEK', raidTargets: [] }))).toBe(
      false,
    );
    expect(isRaidTargetMatch(raidCard, createTestCard({ name: 'SampleBF' }))).toBe(false);
  });

  it('requires the stepped Raid target to have been played this turn when configured', () => {
    const raidCard = createTestCard({
      raidTargets: [],
      keywords: {
        raid: {
          name: 'raid',
          value: 1,
          onlySteppedRaid: true,
          steppedRaidTargets: ['SampleBF'],
          steppedRaidTargetNotRaidedThisTurn: true,
        },
      },
    });
    const target = createTestCard({ name: 'SampleBF', gameCardId: 'fixtureAZ', isRaided: true });
    const G = createTestGameState();
    expect(isRaidTargetMatch(raidCard, target, { G, playerId: '0' })).toBe(true);
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: 'fixtureAZ',
      zone: 'frontLine',
      playerId: '0',
      cardType: 'character',
    });
    expect(isRaidTargetMatch(raidCard, target, { G, playerId: '0' })).toBe(false);
  });

  it('does not let a granted Raid target bypass onlySteppedRaid', () => {
    const raidCard = createTestCard({
      raidTargets: ['SampleEK'],
      keywords: {
        raid: { name: 'raid', value: 1, onlySteppedRaid: true, steppedRaidTargets: ['SampleBF'] },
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
      raidTargets: ['SampleEK'],
      steppedRaidTargets: ['SampleBF'],
    });
    const targetCard = createTestCard({
      name: 'SampleBE',
      raidTargets: [],
      isRaided: true,
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the matching card has raid targets of its own', () => {
    const raidCard = createTestCard({ raidTargets: ['Pilot One'] });
    const targetCard = createTestCard({
      name: 'Pilot One',
      raidTargets: ['SomeName'],
    });

    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);
  });

  it('fails when the name does not match', () => {
    const raidCard = createTestCard({ raidTargets: ['Pilot One'] });
    const targetCard = createTestCard({ name: 'Pilot Two', raidTargets: [] });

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
    const raidCard = createTestCard({ raidTargets: ['Pilot One'] });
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
    const matchingRaidCard = createTestCard({ name: 'SampleBE', raidTargets: ['SampleCC'] });
    const nonMatchingRaidCard = createTestCard({ name: 'SampleCO', raidTargets: ['SampleCC'] });
    const targetCard = createTestCard({
      name: 'SampleEB',
      raidTargets: [],
      abilities: [
        {
          id: 'fixtureDN-raid-target',
          timing: 'continuous',
          description: 'SampleBE and SampleBE SampleBF can raid onto this card.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              restrictions: {
                name: ['SampleBE', 'SampleBE SampleBF'],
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
    const raidCard = createTestCard({ name: 'SampleBE', raidTargets: ['SampleCC'] });
    const targetCard = createTestCard({
      gameCardId: 'fixtureDN-1',
      name: 'SampleEB',
      raidTargets: [],
      abilities: [
        {
          id: 'fixtureDN-raid-target',
          timing: 'continuous',
          description: 'If no SampleCC on field, SampleBE can raid.',
          conditions: [
            {
              type: 'cardExists',
              operator: '==',
              count: 0,
              restrictions: {
                name: 'SampleCC',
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
                name: 'SampleBE',
              },
            },
          ],
        },
      ],
    });

    // Without context: condition cannot be verified, fails
    expect(isRaidTargetMatch(raidCard, targetCard)).toBe(false);

    // With context, no SampleCC on field -> passes
    const G = createTestGameState({ playerId: '0' });
    G.playerField.frontLine = [targetCard];

    expect(isRaidTargetMatch(raidCard, targetCard, { G, playerId: '0' })).toBe(true);

    // With context, SampleCC on field -> fails
    const fixtureBQ = createTestCard({ name: 'SampleCC', gameCardId: 'fixtureBQ-1' });
    G.playerField.frontLine.push(fixtureBQ);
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
    const targetCard = createTestCard({ name: 'Pilot One', raidTargets: [] });

    expect(isRaidTargetMatch(undefined, targetCard)).toBe(false);
    expect(isRaidTargetMatch(createTestCard({ raidTargets: [] }), targetCard)).toBe(false);
  });

  it('allows matching Raid cards to raid onto a target with raidTarget replacement and restrictions', () => {
    const fixtureCJ = createTestCard({
      name: 'SampleCV',
      abilities: [
        {
          id: 'fixtureCJ-raid-target',
          timing: 'continuous',
          description: 'Your <MageOne> cards with [Raid] can perform Raid on this character.',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'raidTarget',
              restrictions: {
                name: 'MageOne',
                hasRaid: true,
              },
            },
          ],
        },
      ],
    });

    const auraOriginRaid = createTestCard({
      name: 'MageOne',
      raidTargets: ['MageOne'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const auraOriginNoRaid = createTestCard({
      name: 'MageOne',
      raidTargets: [],
    });
    const auraRecipientRaid = createTestCard({
      name: 'MageTwo',
      raidTargets: ['MageTwo'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });

    expect(isRaidTargetMatch(auraOriginRaid, fixtureCJ)).toBe(true);
    expect(isRaidTargetMatch(auraOriginNoRaid, fixtureCJ)).toBe(false);
    expect(isRaidTargetMatch(auraRecipientRaid, fixtureCJ)).toBe(false);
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
      name: 'SampleDM',
      abilities: [
        {
          id: 'fixtureDA-trigger-only-raid-target',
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
      name: 'Shopkeeper',
      raidTargets: ['Shopkeeper'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const fixtureDARaid = createTestCard({
      name: 'SampleDM',
      raidTargets: ['SampleDM'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });

    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget)).toBe(false);
    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget, { timing: 'activateMain' })).toBe(false);
    expect(isRaidTargetMatch(taroRaid, triggerOnlyTarget, { timing: 'onTrigger' })).toBe(true);
    expect(isRaidTargetMatch(fixtureDARaid, triggerOnlyTarget)).toBe(true);
  });
});
