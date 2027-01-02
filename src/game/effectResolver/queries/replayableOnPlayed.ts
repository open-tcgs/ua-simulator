import type { CardAbility } from '@core-types';

export function isRaidActivation(ability: CardAbility): boolean {
  return (
    ability.timing === 'onPlayed' &&
    (ability.id.includes('raid-activation') ||
      /^Raid:\s*Switch to active\b/i.test(ability.description ?? '') ||
      isRaidReadyOnly(ability))
  );
}

function isRaidReadyOnly(ability: CardAbility): boolean {
  const [action] = ability.actions;
  return (
    ability.actions.length === 1 &&
    !ability.choices?.length &&
    !ability.cost &&
    !ability.optional &&
    action?.type === 'switchState' &&
    action.target === 'self' &&
    action.state === 'active' &&
    checksOnlyCurrentRaidState(ability.conditions)
  );
}

function checksOnlyCurrentRaidState(conditions: CardAbility['conditions'] = []): boolean {
  const [condition] = conditions;
  return (
    conditions.length === 1 &&
    condition?.type === 'isRaided' &&
    condition.value !== false &&
    condition.checkProperty === undefined
  );
}

export function getReplayableOnPlayed(ability: CardAbility): CardAbility[] {
  if (!isRaidActivation(ability)) return [ability];

  // Saved cards can still carry the legacy combined Raid and printed ability.
  const printed = ability.description?.match(/(?:\[When Played\]|When Played:)\s*(\S[\s\S]*)/i);
  const [ready, ...actions] = ability.actions;
  if (
    !printed ||
    ready?.type !== 'switchState' ||
    ready.target !== 'self' ||
    ready.state !== 'active' ||
    actions.length === 0
  )
    return [];

  return [
    {
      ...ability,
      id: ability.id.replace('raid-activation', 'when-played'),
      description: printed[1],
      actions,
      choices: ability.choices?.filter(
        ({ id }) => id !== 'move-to-front' && id !== 'stay-in-energy',
      ),
    },
  ];
}
