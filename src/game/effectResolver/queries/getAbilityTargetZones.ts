import { CardAbility, Zones } from '@core-types';
import { AbilityAction, hasActionField } from './actionLike';

type GrantedAbility = NonNullable<
  Extract<AbilityAction, { type: 'gainAbility' }>['grantedAbility']
>;

function hasNestedActions(
  ability: GrantedAbility,
): ability is GrantedAbility & Pick<CardAbility, 'actions' | 'choices'> {
  return 'actions' in ability && Array.isArray(ability.actions);
}

function addTargetZones(action: AbilityAction, zones: Set<Zones>): void {
  if (!hasActionField(action, 'target')) return;
  if (action.target === 'frontLine' || action.target === 'energyLine') {
    zones.add(action.target);
  }
}

function addRestrictionZones(action: AbilityAction, zones: Set<Zones>): void {
  if (hasActionField(action, 'restrictions') && action.restrictions?.zones) {
    action.restrictions.zones.forEach((zone) => zones.add(zone));
  }
  if (action.type === 'placeUnder') {
    action.sourceRestrictions?.zones?.forEach((zone) => zones.add(zone));
    action.destinationRestrictions?.zones?.forEach((zone) => zones.add(zone));
  }
}

function addDestinationZones(action: AbilityAction, zones: Set<Zones>): void {
  if (!hasActionField(action, 'destinationZone')) return;
  if (
    action.destinationZone &&
    action.destinationZone !== 'otherLine' &&
    action.destinationZone !== 'none'
  ) {
    zones.add(action.destinationZone as Zones);
  }
}

function addNestedZones(action: AbilityAction, zones: Set<Zones>): void {
  if (
    action.type === 'gainAbility' &&
    action.grantedAbility &&
    hasNestedActions(action.grantedAbility)
  ) {
    action.grantedAbility.actions.forEach((nestedAction) => {
      addTargetZones(nestedAction, zones);
      addRestrictionZones(nestedAction, zones);
      addDestinationZones(nestedAction, zones);
      addNestedZones(nestedAction, zones);
    });
  }
}

export function getAbilityTargetZones(
  ability: Pick<CardAbility, 'actions' | 'choices'>,
): Set<Zones> {
  const zones = new Set<Zones>();

  const processAction = (action: AbilityAction) => {
    addTargetZones(action, zones);
    addRestrictionZones(action, zones);
    addDestinationZones(action, zones);
    addNestedZones(action, zones);
  };

  ability.actions.forEach(processAction);

  if (ability.choices) {
    ability.choices.forEach((choice) => {
      choice.actions.forEach(processAction);
    });
  }

  return zones;
}
