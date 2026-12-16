import { describe, expect, it } from 'vitest';
import { copyBaseAbilitiesHandler } from '../../../../actions/copyBaseAbilities';
import { getGrantedAbilities } from '../../../../selectors/cardRuntime';
import { createTestCard, createTestField, createTestGameState } from '../../../../test/factories';
import { handleChooseBranch } from './chooseBranch';

function resumeWithCopiedShionAbility(allowChoiceSelectionOverride: boolean | undefined) {
  const allForOne = createTestCard({ name: 'All For One', color: 'purple' });
  const shion = createTestCard({ name: 'Shion', color: 'purple' });
  shion.abilities = [
    {
      id: `UE20BT/TSK-2-051-activateMain-optChoiceDrawAbility-${shion.gameCardId}`,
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
  const rimuru = createTestCard({ name: 'Rimuru', color: 'purple' });
  const G = createTestGameState({
    playerField: createTestField({ frontLine: [allForOne, shion, rimuru] }),
    activeResolution: { phase: 'CHOOSING_BRANCH' },
    fieldEffects: [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: rimuru.gameCardId,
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
      sourceRestrictions: { sameLine: true, excludeName: 'All For One' },
      timings: ['activateMain'],
      duration: 'turn',
    },
    allForOne.gameCardId,
    '0',
    0,
  );
  const copy = getGrantedAbilities(allForOne, G)?.find((ability) =>
    ability.id.startsWith(`${allForOne.gameCardId}-copied-${shion.gameCardId}-`),
  );
  if (!copy) throw new Error('Missing copied Shion ability');
  const pending = { ability: copy, sourceCardId: allForOne.gameCardId, playerId: '0' };
  const resumed: { G: typeof G; pending: typeof pending } = JSON.parse(
    JSON.stringify({ G, pending }),
  );
  return { ...resumed, copy };
}

describe('legacy copied modal abilities', () => {
  it.each(['plain', 'recipient', 'source'])(
    'resumes a donor-granted choice with a %s ID',
    (format) => {
      const { G, pending } = resumeWithCopiedShionAbility(undefined);
      const donor = G.playerField.frontLine[1].gameCardId;
      const grant = format === 'plain' ? '' : '-granted-to-' + pending.sourceCardId;
      const grantSource = format === 'source' ? '-by-' + pending.sourceCardId : '';
      pending.ability.id =
        'UE20BT/TSK-2-051-activateMain-optChoiceDrawAbility-' +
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
    const { G, pending } = resumeWithCopiedShionAbility(undefined);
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
      const { G, pending, copy } = resumeWithCopiedShionAbility(allowChoiceSelectionOverride);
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
