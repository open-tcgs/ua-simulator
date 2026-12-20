import { describe, expect, it, vi } from 'vitest';
import { copyBaseAbilitiesHandler } from '../../../../actions/copyBaseAbilities';
import { getGrantedAbilities } from '../../../../selectors/cardRuntime';
import { createTestCard, createTestField, createTestGameState } from '../../../../test/factories';
import { handleChooseBranch } from './chooseBranch';

vi.mock('./legacyChoiceSelectionOverrideAbilityHashes.json', () => ({
  default: ['0d4e4ceba0163525406d293bcdb3dbeba812773362bf06907d6fc2c1a1a8bd85'],
}));


function resumeWithCopiedGuardAbility(allowChoiceSelectionOverride: boolean | undefined) {
  const collector = createTestCard({ name: 'Collector', color: 'purple' });
  const guard = createTestCard({ name: 'Guard', color: 'purple' });
  guard.abilities = [
    {
      id: `sample-legacy-activateMain-optChoiceDrawAbility-${guard.gameCardId}`,
      timing: 'activateMain',
      allowChoiceSelectionOverride,
      actions: [],
      choices: [
        { id: 'option-blocked', description: 'Draw', actions: [{ type: 'draw', count: 1 }] },
        {
          id: 'option-notblocked',
          description: 'Switch to active',
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        },
      ],
    },
  ];
  const leader = createTestCard({ name: 'Leader', color: 'purple' });
  const G = createTestGameState({
    playerField: createTestField({ frontLine: [collector, guard, leader] }),
    activeResolution: { phase: 'CHOOSING_BRANCH' },
    fieldEffects: [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: leader.gameCardId,
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ],
  });
  copyBaseAbilitiesHandler(
    G,
    {
      type: 'copyBaseAbilities',
      target: 'self',
      source: 'matchingCards',
      sourceRestrictions: { sameLine: true, excludeName: 'Collector' },
      timings: ['activateMain'],
      duration: 'turn',
    },
    collector.gameCardId,
    '0',
    0,
  );
  const copy = getGrantedAbilities(collector, G)?.find((ability) =>
    ability.id.startsWith(`${collector.gameCardId}-copied-${guard.gameCardId}-`),
  );
  if (!copy) throw new Error('Missing copied Guard ability');
  const pending = { ability: copy, sourceCardId: collector.gameCardId, playerId: '0' };
  const resumed: { G: typeof G; pending: typeof pending } = JSON.parse(
    JSON.stringify({ G, pending }),
  );
  return { ...resumed, copy };
}

describe('legacy copied modal abilities', () => {
  it.each(['plain', 'recipient', 'source'])(
    'resumes a donor-granted choice with a %s ID',
    (format) => {
      const { G, pending } = resumeWithCopiedGuardAbility(undefined);
      const donor = G.playerField.frontLine[1].gameCardId;
      const grant = format === 'plain' ? '' : '-granted-to-' + pending.sourceCardId;
      const grantSource = format === 'source' ? '-by-' + pending.sourceCardId : '';
      pending.ability.id =
        'sample-legacy-activateMain-optChoiceDrawAbility-' +
        donor +
        '-copied-from-' +
        donor +
        grant +
        grantSource;
      handleChooseBranch(G, pending, '0', 0);
      expect(G.activeResolution?.selectedChoiceId).toBe('choose-all');
    },
  );

  it('does not grant new offers based on description text or an unknown donor ability', () => {
    const { G, pending } = resumeWithCopiedGuardAbility(undefined);
    pending.ability.id = 'unlisted-copied-from-donor-granted-to-' + pending.sourceCardId;
    pending.ability.description = '{Choose one} of the following:';
    expect(handleChooseBranch(G, pending, '0', 0)).toMatchObject({ stage: 'pickAbilityChoice' });
  });

  it.each([
    { allowChoiceSelectionOverride: undefined, converts: true },
    { allowChoiceSelectionOverride: false, converts: false },
  ])(
    'respects serialized eligibility $allowChoiceSelectionOverride',
    ({ allowChoiceSelectionOverride, converts }) => {
      const { G, pending, copy } = resumeWithCopiedGuardAbility(allowChoiceSelectionOverride);
      pending.ability.id += `-granted-to-${pending.sourceCardId}-by-another-source`;
      const result = handleChooseBranch(G, pending, '0', 0);

      if (converts) {
        expect(G.activeResolution?.selectedChoiceId).toBe('choose-all');
        expect(pending.ability.actions).toEqual(copy.choices?.flatMap((choice) => choice.actions));
      } else {
        expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
        expect(G.activeResolution?.choices?.map((choice) => choice.id)).toEqual([
          'option-blocked',
          'option-notblocked',
        ]);
      }
    },
  );
});
