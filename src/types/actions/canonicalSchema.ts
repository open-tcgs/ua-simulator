import { z } from 'zod';
import { AddBpReferenceModifierActionSchema } from './addBpReferenceModifier';
import { SetEffectiveTypeChoiceActionSchema } from './effectiveTypeChoice';
import { AddEffectiveTypeActionSchema } from './addEffectiveType';
import { SaveBpReferenceActionSchema } from './saveBpReference';
import { ChooseTargetActionSchema } from './chooseTarget';
import { ChooseScalarActionSchema } from './chooseScalar';
import { DeclareAffinityActionSchema } from './declareAffinity';
import { CopyBaseAbilitiesActionSchema } from './copyBaseAbilities';
import { DeRaidActionSchema } from './deRaid';
import { DealDamageActionSchema } from './dealDamage';
import { DrawActionSchema } from './draw';
import { ForceBlockPairActionSchema } from './forceBlockPair';
import { GainEnergyGenerationActionSchema } from './gainEnergyGeneration';
import { GainKeywordActionSchema } from './gainKeyword';
import { RemoveKeywordActionSchema } from './removeKeyword';
import { createGainAbilityActionSchema } from './gainAbility';
import { GenerateEnergyFromFrontLineActionSchema } from './generateEnergyFromFrontLine';
import { GrantCostReplacementActionSchema } from './grantCostReplacement';
import { GrantTargetingProtectionActionSchema } from './grantTargetingProtection';
import { ModifyBPActionSchema } from './modifyBP';
import { ModifyEnergyGenerationMultiplierActionSchema } from './modifyEnergyGenerationMultiplier';
import { ModifyFrontLineLimitActionSchema } from './modifyFrontLineLimit';
import { ModifyNextBpRangeActionSchema } from './modifyNextBpRange';
import { ModifyBpRangeActionSchema } from './modifyBpRange';
import { ModifySnipeTargetRestrictionsActionSchema } from './modifySnipeTargetRestrictions';
import { MoveToZoneActionSchema } from './moveToZone';
import { LineMoveActionSchema } from './lineMove';
import { MoveGroupedCardsActionSchema } from './moveGroupedCards';
import { PlaceUnderActionSchema } from './placeUnder';
import { PlaceFromDeckActionSchema } from './placeFromDeck';
import { SetPlayEntryStateActionSchema } from './setPlayEntryState';
import { PreventApReadyByAbilitiesActionSchema } from './preventApReadyByAbilities';
import { PreventHandPlayActionSchema } from './preventHandPlay';
import { PreventMovementActionSchema } from './preventMovement';
import { PreventBlockingActionSchema } from './preventBlocking';
import { PreventAttackDamageActionSchema } from './preventAttackDamage';
import { PreventAttackingActionSchema } from './preventAttacking';
import { PlayCardActionSchema } from './playCard';
import { RaidActionSchema } from './raid';
import { TransferRaidTopActionSchema } from './transferRaidTop';
import { createReplacementEffectActionSchema } from './replacementEffect';
import { ReducePlayCostActionSchema } from './reducePlayCost';
import { ReduceExtraDrawCostActionSchema } from './reduceExtraDrawCost';
import { ReduceRequiredEnergyActionSchema } from './reduceRequiredEnergy';
import { RestandApActionSchema } from './restandAp';
import { RevealActionSchema } from './reveal';
import { SearchZoneActionSchema } from './searchZone';
import { SidelineActionSchema } from './sideline';
import { SuppressAbilitiesActionSchema } from './suppressAbilities';
import { SwapActionSchema } from './swap';
import { SwitchStateActionSchema } from './switchState';
import { TriggerAbilityActionSchema } from './triggerAbility';
import { WinGameActionSchema } from './winGame';
import { createDelayedTriggerActionSchema } from './delayedTrigger';
import { createScheduleDelayedAbilityActionSchema } from './scheduleDelayedAbility';
import { CreateStateChangeRestrictionActionSchema } from './createStateChangeRestriction';
import { EffectDurationSchema } from './duration';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { validateActionContract } from './actionContract';

type CanonicalActionSchemaDependencies<
  TCardAbilitySchema extends z.ZodType,
  TGrantedAbilityValueSchema extends z.ZodType,
  TTriggerSubstitutionSchema extends z.ZodType,
  TAbilityTimingSchema extends z.ZodType,
  TScheduledAbilitySchema extends z.ZodType = z.ZodNever,
> = {
  CardAbilitySchema: TCardAbilitySchema;
  GrantedAbilityValueSchema: TGrantedAbilityValueSchema;
  TriggerSubstitutionSchema: TTriggerSubstitutionSchema;
  AbilityTimingSchema: TAbilityTimingSchema;
  ScheduledAbilitySchema?: TScheduledAbilitySchema;
};

export function createCanonicalEffectActionSchema<
  TCardAbilitySchema extends z.ZodType,
  TGrantedAbilityValueSchema extends z.ZodType,
  TTriggerSubstitutionSchema extends z.ZodType,
  TAbilityTimingSchema extends z.ZodType,
  TScheduledAbilitySchema extends z.ZodType = z.ZodNever,
>({
  CardAbilitySchema,
  GrantedAbilityValueSchema,
  TriggerSubstitutionSchema,
  AbilityTimingSchema,
  ScheduledAbilitySchema,
}: CanonicalActionSchemaDependencies<
  TCardAbilitySchema,
  TGrantedAbilityValueSchema,
  TTriggerSubstitutionSchema,
  TAbilityTimingSchema,
  TScheduledAbilitySchema
>) {
  const GainAbilityActionSchema = createGainAbilityActionSchema({
    CardAbilitySchema,
    GrantedAbilityValueSchema,
  });
  const ReplacementEffectActionSchema = createReplacementEffectActionSchema({
    TriggerSubstitutionSchema,
  });
  const DelayedTriggerActionSchema = createDelayedTriggerActionSchema(CardAbilitySchema);
  const ScheduleDelayedAbilityActionSchema = createScheduleDelayedAbilityActionSchema(
    CardAbilitySchema,
    ScheduledAbilitySchema,
  );
  const ModifyChoiceSelectionModeActionSchema = shapedObject({
    ...CanonicalActionBaseShape,
    type: z.literal('modifyChoiceSelectionMode'),
    from: z.literal('chooseOne').optional(),
    to: z.enum(['chooseAll', 'chooseTwo']).optional(),
    duration: EffectDurationSchema.optional(),
    useLimit: z.number().int().positive().optional(),
    optionalOnUse: z.boolean().optional(),
    abilityTiming: AbilityTimingSchema.optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  });

  return z
    .discriminatedUnion('type', [
      AddBpReferenceModifierActionSchema,
      SaveBpReferenceActionSchema,
      DrawActionSchema,
      ChooseScalarActionSchema,
      DeclareAffinityActionSchema,
      ChooseTargetActionSchema,
      SidelineActionSchema,
      PlayCardActionSchema,
      SwitchStateActionSchema,
      ModifyBPActionSchema,
      ModifyFrontLineLimitActionSchema,
      ForceBlockPairActionSchema,
      ModifyNextBpRangeActionSchema,
      ModifyBpRangeActionSchema,
      GainKeywordActionSchema,
      RemoveKeywordActionSchema,
      MoveToZoneActionSchema,
      LineMoveActionSchema,
      MoveGroupedCardsActionSchema,
      GainEnergyGenerationActionSchema,
      ReplacementEffectActionSchema,
      SuppressAbilitiesActionSchema,
      RestandApActionSchema,
      TriggerAbilityActionSchema,
      SwapActionSchema,
      GainAbilityActionSchema,
      AddEffectiveTypeActionSchema,
      GrantCostReplacementActionSchema,
      ReduceRequiredEnergyActionSchema,
      RaidActionSchema,
      TransferRaidTopActionSchema,
      ReducePlayCostActionSchema,
      ReduceExtraDrawCostActionSchema,
      SearchZoneActionSchema,
      PlaceFromDeckActionSchema,
      DeRaidActionSchema,
      DealDamageActionSchema,
      CopyBaseAbilitiesActionSchema,
      RevealActionSchema,
      GrantTargetingProtectionActionSchema,
      GenerateEnergyFromFrontLineActionSchema,
      PreventApReadyByAbilitiesActionSchema,
      PreventHandPlayActionSchema,
      PreventMovementActionSchema,
      PreventBlockingActionSchema,
      PreventAttackDamageActionSchema,
      PreventAttackingActionSchema,
      ModifySnipeTargetRestrictionsActionSchema,
      DelayedTriggerActionSchema,
      ScheduleDelayedAbilityActionSchema,
      CreateStateChangeRestrictionActionSchema,
      ModifyChoiceSelectionModeActionSchema,
      WinGameActionSchema,
      ModifyEnergyGenerationMultiplierActionSchema,
      PlaceUnderActionSchema,
      SetPlayEntryStateActionSchema,
      SetEffectiveTypeChoiceActionSchema,
    ])
    .superRefine(validateActionContract)
    .superRefine((action, context) => {
      const sites = [
        {
          restrictions: 'restrictions' in action ? action.restrictions : undefined,
          path: ['restrictions'] as Array<string | number>,
        },
        ...('conditionalRestrictions' in action ? (action.conditionalRestrictions ?? []) : []).map(
          (item, index) => ({
            restrictions: item.restrictions,
            path: ['conditionalRestrictions', index, 'restrictions'],
          }),
        ),
      ];
      const rejectNestedCaps = (
        restrictions: (typeof sites)[number]['restrictions'],
        path: Array<string | number>,
      ): void => {
        restrictions?.anyOf?.forEach((branch, index) => {
          const branchPath = [...path, 'anyOf', index];
          if (branch.selectionStatSumMax) {
            context.addIssue({
              code: 'custom',
              path: [...branchPath, 'selectionStatSumMax'],
              message:
                'Place the combined BP cap on the action restrictions or conditional restrictions',
            });
          }
          rejectNestedCaps(branch, branchPath);
        });
      };
      const hasUniqueSelection = (restrictions: (typeof sites)[number]['restrictions']): boolean =>
        Boolean(restrictions?.uniqueProperty) ||
        (restrictions?.anyOf?.some(hasUniqueSelection) ?? false);
      const dependentSelection =
        ('targetGroups' in action && !!action.targetGroups?.length) ||
        ('selectionRelation' in action && !!action.selectionRelation) ||
        sites.some((site) => hasUniqueSelection(site.restrictions));
      for (const site of sites) {
        rejectNestedCaps(site.restrictions, site.path);
        if (!site.restrictions?.selectionStatSumMax) continue;
        if (
          action.type !== 'sideline' ||
          !('target' in action) ||
          (action.target !== 'choice' && action.target !== 'opponentChoice')
        ) {
          context.addIssue({
            code: 'custom',
            path: [...site.path, 'selectionStatSumMax'],
            message: 'selectionStatSumMax requires an interactive sideline selection',
          });
        } else if (dependentSelection) {
          context.addIssue({
            code: 'custom',
            path: [...site.path, 'selectionStatSumMax'],
            message:
              'selectionStatSumMax cannot be combined with targetGroups, selectionRelation, or uniqueProperty',
          });
        }
      }
      if ('targetGroups' in action) {
        action.targetGroups?.forEach((group, index) => {
          rejectNestedCaps(group.restrictions, ['targetGroups', index, 'restrictions']);
          if (!group.restrictions?.selectionStatSumMax) return;
          context.addIssue({
            code: 'custom',
            path: ['targetGroups', index, 'restrictions', 'selectionStatSumMax'],
            message:
              'Place the combined BP cap on the action restrictions or conditional restrictions',
          });
        });
      }
      if (!('restrictions' in action) || !action.restrictions) return;
      const restrictions = action.restrictions;
      if (!('selectionStatSumMin' in restrictions) || !restrictions.selectionStatSumMin) return;
      if (
        action.type !== 'moveToZone' &&
        !(action.type === 'switchState' && 'state' in action && action.state === 'resting')
      ) {
        context.addIssue({
          code: 'custom',
          path: ['restrictions', 'selectionStatSumMin'],
          message: 'selectionStatSumMin requires moveToZone or a resting switchState',
        });
      }
      if (
        'selectionRequiredEnergyMin' in restrictions &&
        restrictions.selectionRequiredEnergyMin !== undefined
      ) {
        context.addIssue({
          code: 'custom',
          path: ['restrictions', 'selectionStatSumMin'],
          message: 'selectionStatSumMin cannot be combined with selectionRequiredEnergyMin',
        });
      }
    });
}
