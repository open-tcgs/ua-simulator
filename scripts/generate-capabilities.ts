import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import ts from 'typescript';

import { AbilityTimingSchema, TriggerTypeSchema } from '../src/types/abilities';
import { CardColorSchema } from '../src/types/card/properties';
import { ConditionTypeSchema } from '../src/types/rules/conditions/type';
import { ZonesSchema } from '../src/types/primitives/concepts';
import { EffectTargetSchema } from '../src/types/actions/target';
import { EffectDurationSchema } from '../src/types/actions/duration';
import { ReplacementEffectTypeSchema } from '../src/types/actions/replacementEffect';
import { CanonicalEffectActionSchema } from '../src/types/actions/schemas';
import {
  TopDeckActionSchema,
  TopDeckDestinationSchema,
  TopDeckVisibilitySchema,
  TopDeckOrderModeSchema,
  TopDeckDeckOwnerSchema,
  DeckWindowDecisionOwnerSchema,
  TopDeckResultSourceSchema,
} from '../src/types/actions/deckWindow';
import { ActionZonesSchema } from '../src/types/primitives/concepts';
import { createAnyOfConditionSchema } from '../src/types/rules/conditions/context/anyOf';
import { NonRecursiveCardConditionSchemaOptions } from '../src/types/rules/conditions/registry';
import { CardConditionSchema } from '../src/types/rules/conditions/schema';
import { ALL_ACTION_TYPES } from '../src/types/actions/actionTypes';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_DIGEST_PATH = path.join(ROOT_DIR, 'docs', 'ENGINE_DIGEST.md');
const ENGINE_CAPABILITIES_PATH = path.join(ROOT_DIR, 'capabilities', 'ENGINE_CAPABILITIES.json');

interface CapabilityAction {
  type: string;
  requiredFields: string[];
  optionalFields: string[];
}

interface CapabilityCondition {
  type: string;
  fields: string[];
}

interface ExecutionPattern {
  name: string;
  description: string;
  trigger: string;
  consumers: string[];
  example: Record<string, unknown>;
}

interface EngineCapabilitiesFile {
  digestSha256: string;
  actionTypes: CapabilityAction[];
  conditionTypes: CapabilityCondition[];
  enums: Record<string, string[]>;
  executionPatterns: readonly ExecutionPattern[];
  invariants: string[];
}

export const EXECUTION_PATTERNS: readonly ExecutionPattern[] = [
  {
    name: 'selfChoosesIf',
    description:
      'Give an opponent-controlled menu to the ability controller when all field conditions hold. Pre-choice targeting stays with its original player.',
    trigger: 'when opening the branch menu',
    consumers: ['choices'],
    example: {
      selfChoosesIf: {
        conditions: [
          {
            type: 'cardExists',
            restrictions: {
              targetField: 'self',
              zones: ['frontLine', 'energyLine'],
              name: 'Gyaos',
            },
          },
        ],
      },
    },
  },
  {
    name: 'savedResultConditionalRestrictions',
    description:
      'Save the completed placement and change the following target limit only if the placement succeeded. Keep both sentences in the printed ability description.',
    trigger: 'before choosing targets for the dependent action',
    consumers: ['placeUnder', 'sideline'],
    example: {
      actions: [
        {
          type: 'placeUnder',
          target: 'choice',
          count: 1,
          sourceRestrictions: {
            targetField: 'self',
            zones: ['frontLine', 'energyLine'],
            name: 'Mystere',
            excludeSource: true,
            minSelection: 0,
            maxSelection: 1,
          },
          destinationRestrictions: { targetField: 'self', zones: ['frontLine', 'energyLine'] },
          destinationTarget: 'source',
          visibility: 'private',
          saveResultAs: 'placedMystere',
        },
        {
          type: 'sideline',
          target: 'opponentChoice',
          restrictions: {
            targetField: 'opponent',
            zones: ['frontLine'],
            type: 'character',
            minSelection: 0,
            maxSelection: 1,
            bpMax: 2000,
          },
          conditionalRestrictions: [
            {
              conditions: [
                { type: 'savedResultCount', resultKey: 'placedMystere', operator: '==', value: 1 },
              ],
              restrictions: { bpMax: 4000 },
            },
          ],
        },
      ],
    },
  },
  {
    name: 'replaceIf',
    description:
      'For a single target, replace a return to hand or turn block restriction with sideline, or sideline with removal, when all field conditions hold.',
    trigger: 'before the shared target selection',
    consumers: ['moveToZone', 'preventBlocking', 'sideline'],
    example: {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      restrictions: {
        targetField: 'opponent',
        type: 'character',
        zones: ['frontLine'],
        bpMax: 5000,
        minSelection: 0,
        maxSelection: 1,
      },
      replaceIf: {
        conditions: [
          {
            type: 'cardExists',
            restrictions: {
              targetField: 'self',
              zones: ['frontLine', 'energyLine'],
              name: 'Spirits',
            },
          },
        ],
        with: 'sideline',
      },
    },
  },
  {
    name: 'preventAttackDamage',
    description:
      'Prevent the attacking source’s direct and Impact damage for this attack. Battles and separate ability damage still resolve.',
    trigger: 'resolved attack ability',
    consumers: ['preventAttackDamage'],
    example: { type: 'preventAttackDamage', target: 'self', duration: 'thisAttack' },
  },
  {
    name: 'alternateDeckApCost',
    description:
      'Match deck cards against either their normal AP cost or an alternate AP value. Payment is unchanged.',
    trigger: 'deck and deck-origin look windows',
    consumers: ['apMin', 'apMax'],
    example: { apCost: 2, alternateDeckApCost: 1 },
  },
  {
    name: 'liveFieldProtection',
    description:
      'Protect current and future matching field cards after the grant resolves. Omit targetField for your field, or use self, opponent or any. The grant survives source departure.',
    trigger: 'resolved playerField grant',
    consumers: ['grantTargetingProtection'],
    example: {
      type: 'grantTargetingProtection',
      scope: 'playerField',
      target: 'all',
      duration: 'turn',
      restrictions: { type: 'character', targetField: 'any', zones: ['frontLine', 'energyLine'] },
      protections: [{ actions: ['sideline'], sources: ['ability'], sourceOwner: 'any' }],
    },
  },
  {
    name: 'preventApReadyByAbilities',
    description:
      'Prevent your ability-driven AP readiness through the end of the turn. Normal turn readiness and spending AP remain available.',
    trigger: 'resolved player restriction',
    consumers: ['restandAp', 'switchState'],
    example: { type: 'preventApReadyByAbilities', duration: 'turn' },
  },
  {
    name: 'handUseCount',
    description:
      'Count genuine hand uses. Use handUses for the current turn, or handUsesBeforeSourcePlay to count only occurrences before the exact triggering play. Characters placed by effects do not count.',
    trigger: 'turn history or exact triggering play',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'playedThisTurn',
      countMode: 'handUsesBeforeSourcePlay',
      operator: '>=',
      count: 3,
    },
  },
  {
    name: 'requiredEventSidelineTarget',
    description:
      'An event can require a legal target for an opening sideline choice before it is played. The gate reads the authored selection minimum. A replacement that stops a legal removal does not stop subsequent independent actions.',
    trigger: 'event play',
    consumers: ['sideline', 'requiresTargetOnEventPlay'],
    example: {
      type: 'sideline',
      target: 'opponentChoice',
      requiresTargetOnEventPlay: true,
      restrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
    },
  },
  {
    name: 'targetingProtectionSourcePlayZones',
    description:
      "A protection can match a source card's original play zone. A Life Trigger has no play origin, even when printed on an Event.",
    trigger: 'target selection and admission',
    consumers: ['evaluateProtectionRulesForTarget', 'getRecordedPlaySourceZone'],
    example: {
      timing: 'continuous',
      actions: [],
      protection: [
        {
          sources: ['event'],
          actions: ['choose'],
          sourceOwner: 'opponent',
          sourcePlayZones: ['hand'],
        },
      ],
    },
  },
  {
    name: 'nextMatchingActivation',
    description:
      'Waive Pay 1 AP on the next matching Activate Main this turn, even for a later entrant. Spend the grant when activation commits.',
    trigger: 'activation payment',
    consumers: ['grantCostReplacement'],
    example: {
      type: 'grantCostReplacement',
      nextMatchingActivation: true,
      timing: 'activateMain',
      replace: { ap: 1 },
      with: {},
      optional: false,
      restrictions: { targetField: 'self', name: 'Daisy Ogre', color: ['red'] },
    },
  },
  {
    name: 'reserveOneHiddenHandCard',
    description:
      'The opponent privately reserves one hand card. Reveal the others in place and limit the follow-up to this saved result in that hand.',
    trigger: 'opponentDecision with keepHidden on a hand reveal',
    consumers: ['revealHandler', 'getValidTargetsForAction'],
    example: {
      type: 'reveal',
      sourceZone: 'hand',
      target: 'opponentDecision',
      keepHidden: 1,
      restrictions: { zones: ['hand'], targetField: 'opponent', minSelection: 1, maxSelection: 1 },
      saveResultAs: 'exposed',
    },
  },
  {
    name: 'privateOpponentRandomLook',
    description:
      'Use chooser opponentRandom on a private own-deck look to reveal and save one uniform opponent pick. Resolve the exact saved card before ordering the remainder.',
    trigger: 'private look at the resolving player’s deck',
    consumers: ['lookAtTopDeckHandler', 'recordPublicRevealBatch'],
    example: {
      type: 'lookAtTopDeck',
      lookId: 'blind',
      visibility: 'look',
      count: 7,
      chooser: 'opponentRandom',
      saveResultAs: 'pick',
    },
  },
  {
    name: 'playDiscountPerRequiredEnergy',
    description:
      'On resolution, discount one matching play per distinct printed required energy this turn. Use useLimitPer without useLimit or untilNextPlayOf. Only committed plays spend values.',
    trigger: 'matching play commitment',
    consumers: ['matchesPlayCostReduction', 'consumeQuotedPlayCostReductions'],
    example: {
      type: 'reducePlayCost',
      reduction: { ap: 1 },
      useLimitPer: 'requiredEnergy',
      restrictions: { type: 'event', color: ['red'], zones: ['hand'] },
    },
  },
  {
    name: 'resolvedTurnBpRange',
    description:
      'Use modifyNextBpRange with useLimit unlimited to widen each BP-range choice by the resolving player for the rest of this turn. Omit useLimit for only the next qualifying choice. Use targetField opponent or self to widen and spend only on a selected field Character on that side.',
    trigger: 'target selection after the source resolves',
    consumers: ['getValidTargetsForAction', 'selectAbilityTarget'],
    example: { type: 'modifyNextBpRange', amount: 1000, duration: 'turn', useLimit: 'unlimited' },
  },
  {
    name: 'candidateScopedBpRange',
    description:
      'A passive BP range modifier may apply to chosen field Characters on only one side of the field, including mixed-side selections and Color Triggers.',
    trigger: 'target selection',
    consumers: ['getValidTargetsForAction', 'selectAbilityTarget'],
    example: {
      timing: 'continuous',
      actions: [{ type: 'modifyBpRange', amount: 1000, scope: { rangeTargetField: 'opponent' } }],
    },
  },
  {
    name: 'requiredOpeningTarget',
    description:
      'An Event or Activate Main ability that requires an opening target checks the first applicable operation before taking payment. Use a positive selection minimum on the opening action. Later actions resolve after commitment.',
    trigger: 'Event and Activate Main admission',
    consumers: ['canPlayCard', 'canActivateAbility'],
    example: {
      timing: 'activateMain',
      requireLegalOpeningTarget: true,
      cost: { resting: true },
      actions: [
        {
          type: 'moveToZone',
          target: 'opponentChoice',
          destinationZone: 'removal',
          restrictions: { zones: ['frontLine'], targetField: 'opponent', minSelection: 1 },
        },
      ],
    },
  },
  {
    name: 'effectiveEnergyGenerationMax',
    description:
      "A target restriction can compare the candidate's live energy generation, including continuous and temporary modifiers.",
    trigger: 'target selection',
    consumers: ['checkEnergyGenerationRestrictions'],
    example: {
      timing: 'onPlayed',
      actions: [
        {
          type: 'chooseTarget',
          target: 'opponentChoice',
          count: 1,
          restrictions: { zones: ['energyLine'], effectiveEnergyGenerationMax: 1 },
        },
      ],
    },
  },
  {
    name: 'placeUnderSourceParentFilter',
    description:
      'Filter the original host of a selected undercard with parentRestrictions; sourceRestrictions still filters the attachment itself and destinationRestrictions filters receiving hosts.',
    trigger: 'choosing an existing undercard to attach to another host',
    consumers: ['placeUnder'],
    example: {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      sourceRestrictions: { zones: ['under'], targetField: 'self', visibility: 'private' },
      parentRestrictions: { type: 'character', targetField: 'self' },
      destinationRestrictions: {
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
        type: 'character',
      },
      visibility: 'private',
    },
  },
  {
    name: 'attackerFilteredBlocking',
    description:
      'Give the selected blocker a restriction against matching attackers. Check the current attacker at each block declaration.',
    trigger: 'this character cannot block characters with a specific name',
    consumers: ['preventBlocking'],
    example: {
      type: 'preventBlocking',
      target: 'lastChosen',
      duration: 'turn',
      attackerRestrictions: { name: { type: 'regex', value: 'Deviluke' } },
    },
  },
  {
    name: 'raidBaseImmunity',
    description:
      'Exclude the recipient from Raid bases while the keyword is active, including effect Raids and stepped Raids.',
    trigger: 'This character cannot be Raided.',
    consumers: ['gainKeyword', 'isRaidTargetMatch'],
    example: { type: 'gainKeyword', target: 'self', keyword: 'cantBeRaided', duration: 'turn' },
  },
  {
    name: 'allLocationRequiredEnergy',
    description:
      'Use either the current or alternate required energy in any location. Match both color and bounds on one profile. Payment and original-energy checks retain printed values.',
    trigger: 'also treated as having another required energy in all locations',
    consumers: ['alternateRequiredEnergy'],
    example: { alternateRequiredEnergy: [{ zones: 'all', color: 'blue', requiredEnergy: 5 }] },
  },
  {
    name: 'filteredFrontLineComparison',
    description:
      'Apply the same character state filter to both front lines. Compare the controller count to the opponent count at resolution.',
    trigger: 'fewer active characters on your front line than on the opposing front line',
    consumers: ['fieldComparison'],
    example: {
      type: 'fieldComparison',
      value: 'frontLine',
      operator: '<',
      restrictions: { type: 'character', isResting: false },
    },
  },
  {
    name: 'fieldCharacterRequiredEnergy',
    description:
      'Compare the total current required energy of your field characters. Both lines contribute once per character, regardless of how many profiles it has.',
    trigger: 'a required-energy total on the field',
    consumers: ['aggregateCount'],
    example: {
      type: 'aggregateCount',
      operator: '>=',
      value: 25,
      sources: [
        {
          source: 'zoneAggregate',
          zone: 'field',
          targetField: 'self',
          mode: 'sum',
          property: 'requiredEnergy',
          restrictions: { type: 'character' },
        },
      ],
    },
  },
  {
    name: 'distinctPrintedTriggerTypes',
    description:
      'Count each printed onTrigger type once among matching cards. Cards without a declared printed type add zero. Use cardExists distinctBy for thresholds and zoneAggregate distinct mode for scaling.',
    trigger: 'distinct Trigger count in eligible cards',
    consumers: ['cardExists', 'zoneAggregate', 'dynamicBpMax'],
    example: {
      type: 'cardExists',
      distinctBy: { property: 'triggerType' },
      operator: '>=',
      count: 3,
      restrictions: {
        targetField: 'self',
        zones: ['sidelined'],
        type: 'event',
        color: ['blue'],
        baseRequiredEnergyMax: 3,
      },
    },
  },
  {
    name: 'completedRaidPayment',
    description:
      'Match the AP paid for a completed Raid by this player from any zone. Use zero for a free Raid and excludeSource to count only other instances.',
    trigger: 'completed Raid with a specific AP payment',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'completedRaidThisTurn',
      apCostPaid: 0,
      sourceRestrictions: { name: 'Mentor', excludeSource: true },
    },
  },
  {
    name: 'ownCharacterDealtLifeDamage',
    description:
      'Tests committed Life damage dealt to the opponent this turn by a Character on the ability controller’s field. It includes attacks, Impact and that Character’s effects. The default is at least one Life card removed.',
    trigger: 'committed Life damage',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'characterDealtDamage',
      sourceOwner: 'self',
      targetField: 'opponent',
    },
  },
  {
    name: 'ownBattleLossThisTurn',
    description:
      'Match a committed battle loss on the ability controller’s side earlier this turn. The loser can be an attacker or defender and can have moved or left the field.',
    trigger: 'turn-history condition',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'lostBattleThisTurn',
      targetField: 'self',
      restrictions: { excludeSource: true },
    },
  },
  {
    name: 'excludeChosenCardNumber',
    description:
      'Exclude the previous selection’s printed card number, including alternate art. For a Raid exchange, the outgoing top is the previous selection and the replacement uses the separately saved promoted base.',
    trigger: 'target selection after a chosen card',
    consumers: ['excludesChosenCardProperties', 'deRaid', 'playCard'],
    example: { restrictions: { excludesChosenCardProperties: ['cardNumber'] } },
  },
  {
    name: 'passiveAttackGrant',
    description:
      'Check passive grants on the matching allied attacker at declaration (onAttack) or when confirmed unblocked before damage (onAttackUnblocked). The attacker is the source. Author gainAbility targeting all without a duration. A printed passive self grant uses target self instead. Its conditions apply to the donor before borrowing, while nested attack conditions apply to the attacker. A printed self grant may also use onAttackWin, which checks the passive at the attacker’s battle-win window. Its once-per-turn use belongs to the attacker and follows the existing Raid and de-Raid resets.',
    trigger: 'onAttack, onAttackUnblocked or onAttackWin (printed self grant)',
    consumers: ['gainAbility'],
    example: {
      type: 'gainAbility',
      target: 'all',
      restrictions: { targetField: 'self', type: 'character' },
      grantedAbility: {
        id: 'attacker-boost',
        timing: 'onAttack',
        actions: [{ type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' }],
      },
    },
  },
  {
    name: 'matchSourceCurrentBp',
    description:
      'Match the exact effective BP of the ability source. A granted attack ability uses the attacking character as its source.',
    trigger: 'source-relative target selection',
    consumers: ['matchesSourceCardProperties'],
    example: { restrictions: { matchesSourceCardProperties: ['currentBp'] } },
  },
  {
    name: 'confirmOptionalAttackEnd',
    description:
      'A cost-free optional attack-end ability can ask before any action resolves. Declining preserves its named or per-card usage limit. The accepted ability can then prompt for further targets.',
    trigger: 'onAttackEnd',
    consumers: ['confirmOptionalBeforeActions', 'namedOPT', 'oncePerTurn'],
    example: {
      timing: 'onAttackEnd',
      optional: true,
      confirmOptionalBeforeActions: true,
      namedOPT: 'Gamera attack-end',
      actions: [
        { type: 'deRaid', target: 'self', destinationZone: 'deck', moveLocation: 'bottom' },
      ],
    },
  },
  {
    name: 'committedOwnAbilityDraw',
    description:
      'onOwnAbilityDraw fires once after an ability draws one or more cards into its own controller’s hand. Use duringYourTurn and triggerPhase main for a printed own Main Phase limitation, and onlyTurnPlayed false when the print excludes the play turn.',
    trigger: 'onOwnAbilityDraw',
    consumers: ['triggerPhase', 'onlyTurnPlayed', 'switchState'],
    example: {
      timing: 'onOwnAbilityDraw',
      conditions: [
        { type: 'zoneCheck', value: 'frontLine' },
        { type: 'duringYourTurn' },
        { type: 'triggerPhase', value: 'main' },
        { type: 'onlyTurnPlayed', value: false },
      ],
      actions: [{ type: 'switchState', target: 'self', state: 'active' }],
    },
  },
  {
    name: 'mandatoryInstanceChoiceLimit',
    description:
      'Use oncePerTurn on each option of a mandatory choice-only Activate Main menu to track the selection by physical source. When that copy has used every option, it cannot activate the menu or pay its cost this turn. Available options that allow zero targets still count.',
    trigger: 'Activate Main choice admission',
    consumers: ['canActivateAbility', 'CardChoice.oncePerTurn'],
    example: {
      id: 'choose-once-per-copy',
      timing: 'activateMain',
      cost: { resting: true },
      actions: [],
      choices: [
        {
          id: 'draw',
          description: 'Draw a card.',
          oncePerTurn: true,
          actions: [{ type: 'draw', count: 1 }],
        },
        {
          id: 'boost',
          description: 'This character gains 2000 BP this turn.',
          oncePerTurn: true,
          actions: [{ type: 'modifyBP', target: 'self', amount: 2000, duration: 'turn' }],
        },
      ],
    },
  },
  {
    name: 'directRaidBaseAffinity',
    description:
      'Use directRaidBaseRestriction to check the affinity of the linked direct Raid base in the first undercard slot. The same base must satisfy every supplied criterion.',
    trigger: 'condition on a Raided card',
    consumers: ['directRaidBaseRestriction'],
    example: { type: 'directRaidBaseRestriction', restrictions: { affinity: 'Sea' } },
  },
  {
    name: 'chosenRaidBaseEnergyReduction',
    description:
      'Use a self Raid-only passive reduceRequiredEnergy with raidBaseRestrictions for the chosen base’s affinity or current undercard count. Other legal Raid bases keep their usual price.',
    trigger: 'Raid energy preview and payment',
    consumers: ['reduceRequiredEnergy', 'getEffectiveRequiredEnergy'],
    example: {
      type: 'reduceRequiredEnergy',
      target: 'self',
      amount: 2,
      appliesTo: ['raid'],
      raidBaseRestrictions: {
        cardsUnderCount: { operator: '>=', value: 1, visibility: 'hidden' },
      },
    },
  },
  {
    name: 'borrowPrintedWhenPlayed',
    description:
      'The activating character resolves the chosen allied character’s printed When Played abilities as its own. The donor supplies Raid eligibility. Costs and self targets belong to the activating character. This does not play a card or perform Raid.',
    trigger: 'activateMain',
    consumers: ['triggerAbility'],
    example: {
      type: 'triggerAbility',
      abilityTiming: 'onPlayed',
      asSource: true,
      target: 'choice',
      restrictions: {
        type: 'character',
        targetField: 'self',
        zones: ['frontLine', 'energyLine'],
        minSelection: 1,
        maxSelection: 1,
        energyMax: 2,
      },
    },
  },
  {
    name: 'borrowPrintedWhenAttacking',
    description:
      'During an attack, the attacker resolves the chosen own field character’s printed When Attacking abilities in order as their own. A Raid-gated ability requires the chosen character to be Raided. Costs and self targets belong to the attacker, and choosing zero skips the effect. No additional attack is declared.',
    trigger: 'onAttack',
    consumers: ['triggerAbility'],
    example: {
      type: 'triggerAbility',
      abilityTiming: 'onAttack',
      asSource: true,
      target: 'choice',
      restrictions: {
        targetField: 'self',
        zones: ['frontLine', 'energyLine'],
        type: 'character',
        excludeName: 'Isagi Yoichi',
        minSelection: 0,
        maxSelection: 1,
      },
    },
  },
  {
    name: 'faceDownUnderCardSidelined',
    description:
      'Observe the exact face-down attachment that moved from under a character on your field to your sideline. The former host identity is captured before departure. Use isSource to react as the moved card or isNotSource to react as another card. excludeHostName can filter the former host, including its effective name and aliases.',
    trigger: 'onSidelined',
    consumers: ['underCardMovementEvent', 'triggeringCard'],
    example: {
      conditions: [
        { type: 'zoneCheck', checkProperty: 'previousZone', value: 'under' },
        { type: 'isNotSource' },
        {
          type: 'underCardMovementEvent',
          to: 'sidelined',
          previousVisibility: 'private',
          excludeHostName: 'Isagi Yoichi',
        },
      ],
      actions: [{ type: 'moveToZone', target: 'triggeringCard', destinationZone: 'under' }],
    },
  },
  {
    name: 'previousHandUse',
    description:
      'Match the immediately preceding use from the same player’s hand this turn. beforeSourcePlay matches before the exact triggering hand use. The matcher can check effective required energy at use and whether it performed Raid.',
    trigger: 'hand play quote or When Played',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'previousHandUse',
      handUseMatch: { name: 'Vodka', beforeSourcePlay: true },
    },
  },
  {
    name: 'ownAbilityLineMovementOccurrences',
    description:
      'Count distinct successful Front Line to Energy Line or Energy Line to Front Line ability movement batches. An own-effect swap counts once, even when it moves two cards.',
    trigger: 'successful line movement by an ability',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      countMode: 'occurrences',
      sourceOwner: 'self',
      cause: 'ability',
      count: 2,
      restrictions: { type: 'character' },
    },
  },
  {
    name: 'activeApCount',
    description:
      'Scale an action by the controller’s active AP cards at resolution. Count AP Line cards that are available and unused.',
    trigger: 'effect resolution',
    consumers: ['dynamicCount', 'draw'],
    example: {
      type: 'draw',
      dynamicCount: { source: 'apCount', state: 'active', baseValue: 0, perCount: 1 },
    },
  },
  {
    name: 'cardsDrawnThisTurn',
    description:
      'Sum committed cardsDrawn counts for the player who received the cards. Includes normal turn draws, extra draws, and ability draws to hand. Use the same total for a history threshold or a scaled BP limit.',
    trigger: 'committed draw history',
    consumers: ['historyCheck', 'dynamicCount', 'dynamicBpMax'],
    example: {
      conditions: [
        { type: 'historyCheck', value: 'cardsDrawnThisTurn', targetField: 'self', count: 4 },
      ],
      restrictions: {
        dynamicBpMax: {
          source: 'dynamicCount',
          count: {
            source: 'cardsDrawnThisTurn',
            targetField: 'self',
            baseValue: 0,
            perCount: 1000,
          },
        },
      },
    },
  },
  {
    name: 'sourceLineMovesThisTurn',
    description:
      'Count committed Front Line to Energy Line and Energy Line to Front Line moves of the ability source during its current field stay this turn. An ordinary move or its part in a swap counts once. Plays, other instances and same-line changes do not count. As a historyCheck value, it requires at least one qualifying move.',
    trigger: 'committed movement history',
    consumers: ['dynamicCount', 'modifyBP', 'historyCheck'],
    example: {
      type: 'modifyBP',
      target: 'self',
      dynamicCount: { source: 'sourceLineMovesThisTurn', baseValue: 0, perCount: 1000 },
    },
  },
  {
    name: 'attackDeclarationLineHistory',
    description:
      'Filter attackedThisTurn with from: frontLine or energyLine. Use restrictions.excludeSource to omit declarations by the source instance. The recorded line stays the same if the attacker moves or leaves the field. Legacy declarations without a line count only when from is omitted.',
    trigger: 'committed attack declaration history',
    consumers: ['historyCheck'],
    example: {
      type: 'historyCheck',
      value: 'attackedThisTurn',
      from: 'energyLine',
      targetField: 'self',
      operator: '==',
      count: 0,
    },
  },
  {
    name: 'oppositeLineCardExists',
    description:
      'Use sameLine: false in card restrictions to require a card on the other field line from the source. Both cards must occupy the controller’s Front Line or Energy Line.',
    trigger: 'field-relative conditions or selection',
    consumers: ['cardExists', 'CardRestrictions'],
    example: {
      type: 'cardExists',
      restrictions: {
        targetField: 'self',
        zones: ['frontLine', 'energyLine'],
        affinity: 'Vorpal Bunny',
        sameLine: false,
      },
    },
  },
  {
    name: 'combatRestrictionSourceAffinity',
    description:
      'Check a character for a targeted attack or block prohibition from the specified source affinity. The grant retains the affinity when the source leaves.',
    trigger: 'a payoff for an existing attack or block prohibition',
    consumers: ['savedResultCardMatch', 'CardRestrictions'],
    example: {
      type: 'savedResultCardMatch',
      resultKey: 'enemy',
      restrictions: {
        hasActionRestriction: {
          kinds: ['attack', 'block'],
          sourceRestrictions: { affinity: 'Seigi Chojin' },
        },
      },
    },
  },
  {
    name: 'activeFieldEntry',
    description:
      'Matching cards played onto your field by any method enter active. One use expires on the first matching placement. Use all for every placement this turn. A hand-use discount is independent.',
    trigger: 'committed field play including effect play or Raid',
    consumers: ['setPlayEntryState'],
    example: {
      type: 'setPlayEntryState',
      affinity: 'Onegai! Cinderella',
      state: 'active',
      duration: 'turn',
      uses: 1,
    },
  },
  {
    name: 'committedAttackCount',
    description:
      'Attack counts include the current declaration before damage, block rules, and When Attacking abilities are evaluated. Omit targetField for the source character, use self or opponent for one side, and use any for both sides combined.',
    trigger: 'committed attack declaration',
    consumers: ['attackCount'],
    example: {
      type: 'attackCount',
      targetField: 'self',
      operator: '==',
      value: 1,
    },
  },
  {
    name: 'ownSideAttackEndObserver',
    description:
      'Use an onAttackEnd condition with triggeringCardMatch and attackingPlayer: self to observe both the source and its allies. The committed attacking player still matches after the attacker leaves play. Keep isNotSource when the printed text means another character.',
    trigger: 'completed attack after battle and Life triggers',
    consumers: ['triggeringCardMatch'],
    example: {
      timing: 'onAttackEnd',
      conditions: [{ type: 'triggeringCardMatch', attackingPlayer: 'self' }],
    },
  },
  {
    name: 'distinctEffectiveCardNames',
    description:
      'Use cardExists distinctBy: { property: effectiveName } to count distinct card names. A card authored with treatedAsNames contributes those names in place of its display name. Lookup aliases do not add counted names. Use uniqueProperty: name to keep one value per matching card.',
    trigger: 'current cards matching the condition',
    consumers: ['cardExists'],
    example: {
      type: 'cardExists',
      targetField: 'self',
      operator: '>=',
      count: 4,
      distinctBy: { property: 'effectiveName' },
      restrictions: { affinity: 'The 7th Squad' },
    },
  },
  {
    name: 'opponentAttackPhaseEntryDecision',
    description:
      'An ability controlled by the non-turn player triggers once at attack-phase entry, even if no attack is declared. opponentDecision lets the turn player choose.',
    trigger: 'onOpponentAttackPhaseStart',
    consumers: ['switchState'],
    example: {
      timing: 'onOpponentAttackPhaseStart',
      actions: [
        {
          type: 'switchState',
          target: 'opponentDecision',
          state: 'resting',
          count: 1,
          restrictions: {
            zones: ['frontLine'],
            type: 'character',
            targetField: 'opponent',
            isResting: false,
            minSelection: 1,
            maxSelection: 1,
          },
        },
      ],
    },
  },
  {
    name: 'liveCrossCardKeywordGrant',
    description:
      'A passive gainKeyword with target all grants its keyword to matching cards on either field line while the provider and its conditions remain active. Match the beneficiary’s current side, line, and attachments, and use excludeSource when the print says other cards.',
    trigger: 'live field keyword queries',
    consumers: ['gainKeyword', 'getLivePassiveKeywords'],
    example: {
      type: 'gainKeyword',
      target: 'all',
      keyword: 'doubleAttack',
      restrictions: {
        targetField: 'self',
        type: 'character',
        zones: ['frontLine', 'energyLine'],
        cardsUnderCount: { operator: '>=', value: 1, visibility: 'hidden' },
      },
    },
  },
  {
    name: 'fixedHandTargetingTax',
    description:
      'Use choose for abilities, snipe for Snipe declarations, or both actions on one protection with a fixed positive sidelineCount for a hand tax. Opponents must reserve distinct eligible cards across all taxes and confirm exactly the requested count for each. Omit sidelineCount for one card. Dynamic counts are unsupported.',
    trigger: 'opponent chooses the protected card with an ability or targets it with Snipe',
    consumers: ['grantTargetingProtection', 'protection'],
    example: {
      type: 'grantTargetingProtection',
      target: 'self',
      duration: 'untilStartOfNextTurn',
      protections: [
        {
          sources: ['character', 'event'],
          actions: ['choose'],
          sourceOwner: 'opponent',
          excludedSourceTimings: ['onTrigger'],
          enforcement: { mode: 'tax', cost: { placeFromHandToSideline: true, sidelineCount: 2 } },
        },
      ],
    },
  },
  {
    name: 'saveRaidBaseAs',
    description:
      'Use saveRaidBaseAs on sideline or moveToZone to sidelined to record exact public Raid bases after successful field departures separately from saveResultAs. Later choices use restrictions.savedResultKey and zones: ["sidelined"].',
    trigger: 'sidelined Raid character',
    consumers: ['sideline', 'moveToZone'],
    example: {
      type: 'sideline',
      target: 'choice',
      saveResultAs: 'departed',
      saveRaidBaseAs: 'base',
    },
  },
  {
    name: 'detachedBasePrintedGeneration',
    description:
      'Use deRaid with detachBase and saveResultAs to record the exact detached base. For moveToZone from under, detachBase limits the choice to the direct Raid base. Read printed energyGeneration from one saved result, ignoring temporary and field grants. Gate the draw on successful movement before adding a constant.',
    trigger: 'resolved Raid base detachment',
    consumers: ['deRaid', 'moveToZone', 'draw'],
    example: {
      actions: [
        {
          type: 'deRaid',
          target: 'choice',
          detachBase: true,
          destinationZone: 'removal',
          saveResultAs: 'base',
        },
        {
          type: 'draw',
          conditions: [{ type: 'savedResultCount', resultKey: 'base', operator: '==', value: 1 }],
          dynamicCount: {
            source: 'savedResultPrintedStat',
            resultKey: 'base',
            stat: 'energyGeneration',
            baseValue: 1,
            perCount: 1,
          },
        },
      ],
    },
  },
  {
    name: 'copySavedResultKeywordValue',
    description:
      'Save a single field character selection with chooseTarget.resultKey. A later gainKeyword action can read that character’s current Damage (+1) or Impact (+1) stacks. An empty, multiple-card, or off-field result contributes zero.',
    trigger: 'resolved single-character selection',
    consumers: ['gainKeyword'],
    example: {
      type: 'gainKeyword',
      target: 'self',
      keyword: 'damage+',
      dynamicKeywordCount: {
        source: 'savedResultKeywordValue',
        resultKey: 'chosen-character',
        keyword: 'damage+',
        baseValue: 0,
        perCount: 1,
      },
      duration: 'turn',
    },
  },
  {
    name: 'combinedCurrentBpSelection',
    description:
      'Interactive sideline selections can cap combined current BP with restrictions.selectionStatSumMax. The chooser and authoritative engine enforce the same budget.',
    trigger: 'interactive sideline selection',
    consumers: ['sideline', 'CardRestrictions'],
    example: {
      type: 'sideline',
      target: 'opponentChoice',
      restrictions: {
        zones: ['frontLine'],
        minSelection: 0,
        maxSelection: 2,
        selectionStatSumMax: { stat: 'currentBp', value: 6000 },
      },
    },
  },
  {
    name: 'sourceRelativeCurrentBpCeiling',
    description:
      'dynamicBpMax with sourceCurrentBp applies an optional offset after the multiplier and evaluates both cards using current BP at target selection.',
    trigger: 'source-relative current BP target restriction',
    consumers: ['CardRestrictions', 'dynamicBpMax'],
    example: { restrictions: { dynamicBpMax: { source: 'sourceCurrentBp', offset: -1000 } } },
  },
  {
    name: 'sequentialOptionalOnPlay',
    description:
      'An optional on-play ability can offer an optionalFallback only when its first branch is skipped. Each branch offers Use/Skip before executing, and accepting either commits the entry.',
    trigger: 'onPlayed',
    consumers: ['optionalFallback', 'confirmOptionalBeforeActions'],
    example: {
      optional: true,
      actions: [{ type: 'draw', count: 1 }],
      optionalFallback: {
        description: 'Ready this character.',
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      },
    },
  },
  {
    name: 'targetOwnersNextAttackPhaseCombatRestrictions',
    description:
      'Attack and block restrictions can expire after the selected field instance owner’s next Attack Phase. The effect survives source departure and ends on target departure.',
    trigger: 'resolving a combat restriction against a field instance',
    consumers: ['preventAttacking', 'preventBlocking'],
    example: {
      type: 'preventAttacking',
      target: 'lastChosen',
      duration: 'untilEndOfTargetOwnersNextAttackPhase',
    },
  },
  {
    name: 'continuousCombatRequirements',
    description:
      'Active continuous abilities can require opposing characters to attack if able or limit the source’s Snipe targets by live restrictions.',
    trigger: 'combat legality query',
    consumers: ['opponentMustAttackIfAble', 'snipeTargetRestrictions'],
    example: {
      attackRequirement: { timing: 'continuous', opponentMustAttackIfAble: true },
      snipeRestriction: {
        timing: 'continuous',
        snipeTargetRestrictions: { statComparisons: [{ stat: 'bp', op: '<', value: 2000 }] },
      },
    },
  },
  {
    name: 'filterSavedReveal',
    description:
      'Use reveal.saveResultAs, then target: savedResult and the matching resultKey on moveToZone or playCard. The follow-up restrictions filter only the saved card instances using their current properties and zones.',
    trigger: 'reveal followed by a restricted action in the same resolution',
    consumers: ['moveToZone', 'playCard', 'resolveTargetIds'],
    example: {
      producer: {
        type: 'reveal',
        target: 'choice',
        sourceZone: 'hand',
        count: 2,
        saveResultAs: 'revealed',
      },
      consumer: {
        type: 'moveToZone',
        target: 'savedResult',
        resultKey: 'revealed',
        destinationZone: 'sidelined',
        restrictions: { type: 'character' },
      },
    },
  },
  {
    name: 'lifeSidelineObserver',
    description:
      'Use onSidelined with previousZone life, isNotSource and triggeringCardMatch on the owned card. A Life Trigger that resolves or is declined retains its origin for sideline observers. Set confirmOptionalBeforeActions for a cost-free optional response before its required selection.',
    trigger: 'onSidelined',
    consumers: ['zoneCheck', 'triggeringCardMatch'],
    example: {
      type: 'triggeringCardMatch',
      restrictions: { targetField: 'self', hasTriggerType: 'draw' },
    },
  },
  {
    name: 'zoneScopedTriggerIdentity',
    description:
      'A standalone continuous treatAsNoTrigger declaration overrides Trigger filters only in the named hand/deck zones, including deck-origin look windows. Printed Life Triggers remain active.',
    trigger: 'continuous',
    consumers: ['hasAnyTrigger', 'hasTriggerType', 'excludeTriggerTypes'],
    example: { timing: 'continuous', actions: [], treatAsNoTrigger: { zones: ['hand', 'deck'] } },
  },
  {
    name: 'causalAttachmentHost',
    description:
      'Use destinationTarget: "causalSource" on placeFromDeck to under or placeUnder to bind the live field card captured by causeCardId. On whenRaidedOn this is the raider, while triggeringCard identifies the base. A missing or departed cause cannot receive an attachment. For a cost-free optional whenRaidedOn with later target selection, set confirmOptionalBeforeActions: true to ask before placement.',
    trigger: 'whenRaidedOn',
    consumers: ['placeFromDeck', 'placeUnder'],
    example: {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'under',
      destinationTarget: 'causalSource',
    },
  },
  {
    name: 'placeUnderSavedResultRestrictions',
    description:
      'placeUnder can restrict source cards or destination hosts to exact saved instances with sourceRestrictions.savedResultKey or destinationRestrictions.savedResultKey. The saved card must also satisfy the current zone and other restrictions. A missing or empty result offers no candidates. Use destinationTarget: { type: "savedResult", resultKey } to bind directly to one saved host without a separate host choice.',
    trigger: 'a saved result followed by an attachment in the same resolution',
    consumers: ['placeUnder', 'getValidPlaceUnderSourceIds', 'getValidPlaceUnderDestinationIds'],
    example: {
      producer: {
        type: 'reveal',
        target: 'choice',
        sourceZone: 'hand',
        count: 1,
        saveResultAs: 'revealed',
      },
      consumer: {
        type: 'placeUnder',
        target: 'choice',
        sourceRestrictions: { zones: ['hand'], savedResultKey: 'revealed' },
        destinationRestrictions: { zones: ['frontLine', 'energyLine'] },
        destinationTarget: 'source',
        visibility: 'private',
      },
    },
  },
  {
    name: 'lineDependentEffectPlayState',
    description:
      'playCard.playStateByLine specifies active or resting entry by the committed Front Line or Energy Line. It applies to ordinary effect plays of cards that can enter a field line. The state takes effect after placement, including after a field replacement. An unspecified line keeps ordinary entry behavior. This option cannot be combined with playState, conditionalValue, or Raid entry.',
    trigger: 'ordinary effect play into a committed field line',
    consumers: ['playCard', 'playCardLogic'],
    example: {
      type: 'playCard',
      target: 'choice',
      zones: ['hand'],
      minSelection: 0,
      maxSelection: 1,
      playStateByLine: { frontLine: 'resting', energyLine: 'active' },
    },
  },
  {
    name: 'effectPlayResultExclusion',
    description:
      'playCard.saveResultAs records exact successfully played instance IDs in the current ability resolution, including direct effect Raids, deferred field placement and queued events. Later choice restrictions.excludeSavedResultKey rejects only those saved IDs; same-name duplicates, the ability source and earlier independent resolutions remain eligible. placeUnder can reference exactly one saved host with destinationTarget: { type: "savedResult", resultKey }. Declined or failed plays save no card. Results expire with the resolution. saveResultAs is rejected with directReturnedRaidBase.',
    trigger: 'successful effect play followed by a selection in the same resolution',
    consumers: ['playCard', 'CardRestrictions', 'getValidTargetsForAction', 'resolveTargetIds'],
    example: {
      producer: {
        type: 'playCard',
        target: 'choice',
        zones: ['hand', 'sidelined'],
        playState: 'resting',
        minSelection: 0,
        maxSelection: 1,
        saveResultAs: 'played',
      },
      consumer: {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'deck',
        moveLocation: 'bottom',
        count: 1,
        executeIfCount: { operator: '>=', value: 1 },
        restrictions: {
          zones: ['frontLine', 'energyLine'],
          targetField: 'self',
          excludeSavedResultKey: 'played',
        },
      },
    },
  },
  {
    name: 'conditionalHigherBpBlocking',
    description:
      'A live continuous blockingRequirement restricts blocks to strictly higher current BP defenders only when any ordinary eligible higher blocker exists. Mandatory defenders and selected pairs apply within that set; no higher candidate leaves ordinary rules and independent obligations intact. Suppression, conditions and temporary lifetime apply at decision time.',
    trigger: 'block declaration',
    consumers: [
      'getRequiredBlockerIdsForCurrentAttack',
      'canSkipBlock',
      'declareBlock',
      'CardLine',
    ],
    example: {
      timing: 'continuous',
      actions: [],
      blockingRequirement: { bp: 'higherThanAttacker' },
    },
  },
  {
    name: 'conditionalCappedBpBlocking',
    description:
      'A printed or granted continuous blockingRequirement forces a block with an otherwise legal defender whose current BP is at most value, if any qualify.',
    trigger: 'block declaration',
    consumers: [
      'getRequiredBlockerIdsForCurrentAttack',
      'canSkipBlock',
      'declareBlock',
      'CardLine',
    ],
    example: {
      timing: 'continuous',
      actions: [],
      blockingRequirement: { bp: 'atMost', value: 3000 },
    },
  },
  {
    name: 'liveColoredFieldEnergy',
    description:
      'A continuous field-wide energy grant can supply a fixed color independently of the recipient’s printed color. The original energy-generation restriction compares the printed value before effects.',
    trigger: 'field energy evaluation',
    consumers: ['getEffectiveEnergyGeneration', 'calculateAvailableEnergy'],
    example: {
      timing: 'continuous',
      conditions: [{ type: 'isRaided' }, { type: 'zoneCheck', value: 'frontLine' }],
      actions: [
        {
          type: 'gainEnergyGeneration',
          target: 'all',
          amount: 1,
          fieldGrantColor: 'green',
          restrictions: { targetField: 'self', baseEnergyGenerationMax: 0 },
        },
        {
          type: 'generateEnergyFromFrontLine',
          target: 'all',
          restrictions: { targetField: 'self', baseEnergyGenerationMax: 0 },
        },
      ],
    },
  },
  {
    name: 'watchedPlayDestination',
    description:
      'Match the exact line an observed card was played or Raided onto. With zoneCheck destinationZone, otherLine compares that recorded line with the watcher’s field line, even when the played card then moves.',
    trigger: 'onPlayed',
    consumers: ['zoneCheck', 'triggeringCardMatch'],
    example: {
      timing: 'onPlayed',
      conditions: [
        { type: 'isNotSource' },
        {
          type: 'triggeringCardMatch',
          restrictions: { name: 'Sumika Shiun', type: 'character', targetField: 'self' },
        },
        { type: 'zoneCheck', checkProperty: 'destinationZone', value: 'otherLine' },
      ],
    },
  },
  {
    name: 'namedTurnLimitedTargetSelection',
    description:
      'Count named activations across copies and trigger origins only when the first target selection is confirmed with at least one legal target. An empty confirmation does not spend a use.',
    trigger: 'first target confirmation',
    consumers: ['checkAbilityPreamble', 'markAbilityUsed', 'executeActionStep'],
    example: {
      timing: 'onSidelined',
      namedTurnLimit: { key: 'Haru Urara', maxUses: 113, commit: 'firstTargetSelection' },
      actions: [
        {
          type: 'sideline',
          target: 'choice',
          restrictions: { zones: ['hand'], targetField: 'self', minSelection: 0, maxSelection: 2 },
        },
      ],
    },
  },
  {
    name: 'liveEnergyLineAttackPermission',
    description:
      'Use a continuous gainKeyword with attackFromEnergyLine for permission while its conditions hold. Applies to normal attacks, eligible Snipe attacks, and checks for characters that must attack if able.',
    trigger: 'attack declaration or mandatory attack check',
    consumers: ['gainKeyword'],
    example: {
      timing: 'continuous',
      actions: [{ type: 'gainKeyword', target: 'self', keyword: 'attackFromEnergyLine' }],
    },
  },
  {
    name: 'conditionalAttackerBlockingRestriction',
    description:
      'An attacker’s continuous combatRestrictions exclude blockers that match unblockableBy while the ability is active. Other attackers are evaluated independently.',
    trigger: 'block declaration',
    consumers: ['isLegalBlocker', 'canSkipBlock', 'declareBlock'],
    example: {
      timing: 'continuous',
      actions: [],
      combatRestrictions: [{ unblockableBy: { isRaided: true } }],
    },
  },
  {
    name: 'paidBlockerStaysThisBattle',
    description:
      'A resolved battleLossStays replacement with attack duration keeps the current blocker in place if it loses this battle. The battle still resolves and the replacement expires when the attack ends.',
    trigger: 'whenBlocking',
    consumers: ['replacementEffect'],
    example: { type: 'replacementEffect', effectType: 'battleLossStays', duration: 'attack' },
  },
  {
    name: 'battleLossToDeckBottom',
    description:
      'A winning attacker with battleLossToDeckBottom places the defeated opponent on the bottom of their deck. A live battleLossHandToDeckBottom provider rewrites an existing hand return on a matching friendly attacker. Gate the provider by its printed line.',
    trigger: 'when resolving the attacking character winning a battle',
    consumers: ['replacementEffect'],
    example: {
      type: 'replacementEffect',
      effectType: 'battleLossHandToDeckBottom',
      restrictions: {
        targetField: 'self',
        type: 'character',
        name: { type: 'regex', value: 'Basara' },
      },
    },
  },
  {
    name: 'blindDeckDeparturePayment',
    description:
      'A passive placeTopDeckUnderInstead offers its own host when an opponent ability would sideline it. The controller can keep the host by placing their current deck top face down under it. An empty deck or a declined offer leaves the original movement intact.',
    trigger: 'before an opponent ability sidelines this character',
    consumers: ['replacementEffect', 'gainAbility', 'pickMoveReplacement'],
    example: {
      type: 'replacementEffect',
      effectType: 'placeTopDeckUnderInstead',
      optional: true,
      departureCauses: ['opponentAbility'],
    },
  },
  {
    name: 'opponentAbilityDrawRedirection',
    description:
      'A drawRedirect replacement redirects an opponent’s hand draw from the controller’s ability to the controller’s own deck and hand. The original draw chooser and committed count are unchanged. Author a live replacement on a passive or turn-scoped ability, or resolve a turn-duration replacement for the player.',
    trigger: 'when committing an ability draw for an opponent',
    consumers: ['replacementEffect', 'gainAbility', 'executeAbilityDraw'],
    example: { type: 'replacementEffect', effectType: 'drawRedirect', duration: 'turn' },
  },
  {
    name: 'paidCrossCardDepartureReplacement',
    description:
      'A continuous sacrificeInstead can protect another friendly field card from an opponent ability by resting the provider and sidelining exactly sidelineCount cards chosen from its controller’s hand. Both parts of the cost are committed together; declining lets the original departure proceed.',
    trigger: 'before a qualifying opponent-ability field departure',
    consumers: ['replacementEffect', 'pickMoveReplacement'],
    example: {
      type: 'replacementEffect',
      effectType: 'sacrificeInstead',
      restrictions: { name: 'Himari Azuma', targetField: 'self' },
      departureCauses: ['opponentEvent'],
      departureDestinations: ['sidelined', 'hand', 'deck', 'removal', 'under', 'life'],
      replacementCost: { resting: true, placeFromHandToSideline: true, sidelineCount: 2 },
    },
  },
  {
    name: 'causeFilteredSubstituteSideline',
    description:
      'sidelineOtherInstead tests departureCauses against the movement cause before offering a substitute. An opponentAbility filter reads the effect controller. Use replacementRestrictions to filter the substitute and omit departureCauses for an unfiltered effect. A oncePerTurn limit is spent when the substitute is used.',
    trigger: 'before a qualifying sideline departure',
    consumers: ['replacementEffect', 'pickMoveReplacement'],
    example: {
      type: 'replacementEffect',
      effectType: 'sidelineOtherInstead',
      departureCauses: ['opponentAbility'],
      replacementRestrictions: { targetField: 'self', zones: ['frontLine'] },
    },
  },
  {
    name: 'candidateRestHistory',
    description:
      'CardRestrictions.restedThisTurn accepts legacy booleans or { sourceOwner: "self" | "opponent" }. The object form requires a matching candidate cardRested event from that ability controller or its opponent, caused by an ability effect or an ability cost. Set cause: "ability" to require an effect. Missing provenance/context fails closed. Any qualifying event this turn remains valid after readying; it does not require the candidate to be currently rested.',
    trigger: 'candidate restriction evaluation over current-turn cardRested events',
    consumers: ['CardRestrictions', 'getValidTargetsForAction'],
    example: { restrictions: { restedThisTurn: { sourceOwner: 'self', cause: 'ability' } } },
  },
  {
    name: 'candidateLineMovementHistory',
    description:
      'CardRestrictions.movedThisTurn requires a current-turn move by the candidate between the Front and Energy Lines. excludePhase: "movement" excludes ordinary movement, including manual rule moves recorded in main. savedResultCardMatch applies this restriction to a previously selected card.',
    trigger: 'candidate restriction evaluation over current-turn movedToZone events',
    consumers: ['CardRestrictions', 'getValidTargetsForAction', 'savedResultCardMatch'],
    example: {
      restrictions: { movedThisTurn: { betweenLines: true, excludePhase: 'movement' } },
    },
  },
  {
    name: 'selectiveDepartureReveal',
    description:
      'Reveal up to one captured face-down attachment still in your sideline after the source was sidelined from the field. Use target choice, count 1, minSelection 0 and maxSelection 1. Move only the saved result to hand. Omit target, count and restrictions to reveal all.',
    trigger: 'when this character is sidelined',
    consumers: ['reveal', 'moveToZone'],
    example: {
      type: 'reveal',
      sourceZone: 'under',
      source: 'triggeringDeparture',
      target: 'choice',
      count: 1,
      restrictions: { minSelection: 0, maxSelection: 1 },
      saveResultAs: 'returned',
    },
  },
  {
    name: 'bottommostDepartedRaidCard',
    description:
      'fromTriggeringDeparture: "bottom" restricts an effect-play candidate to the bottommost captured under-card of a raided character that departed a field line. It rejects the departing top, intermediate attachments, unrelated cards, non-Raid snapshots and missing or empty context. The existing true mode accepts the entire departure stack.',
    trigger: 'field departure with triggeringCardPreviousState',
    consumers: ['CardRestrictions', 'playCard'],
    example: {
      restrictions: { fromTriggeringDeparture: 'bottom', zones: ['sidelined'] },
    },
  },
  {
    name: 'savedBpReference',
    description:
      'Snapshot a revealed hand card before movement. Continuous bpReferenceModifier abilities and turn-scoped addBpReferenceModifier effects can optionally adjust this reference without changing the actual card BP. Resolver preflight decides modifiers once before dynamicBpMax target queries or savedBpReferenceKey conditions (bpMin and lastMovedCardMatch); declining continues the owning ability.',
    trigger: 'saveBpReference followed by a saved BP consumer',
    consumers: ['dynamicBpMax', 'bpMin'],
    example: {
      snapshot: { type: 'saveBpReference', resultKey: 'revealed-bp' },
      bpReferenceModifier: {
        amount: 1000,
        optional: true,
        referenceRestrictions: { zones: ['hand'], type: 'character', targetField: 'self' },
      },
      dynamicBpMax: { source: 'savedBpReference', resultKey: 'revealed-bp' },
      condition: { type: 'bpMin', value: 4000, savedBpReferenceKey: 'revealed-bp' },
    },
  },
  {
    name: 'revealedReferenceIdentity',
    description:
      'A continuous revealedReference declaration treats an own publicly revealed hand card as effectiveType/baseBp only within a saved BP reference. The actual card type and power do not change.',
    trigger: 'saveBpReference immediately after own hand reveal',
    consumers: ['lastMovedCardMatch savedBpReferenceKey', 'bpMin', 'dynamicBpMax'],
    example: {
      revealedReference: { sourceZone: 'hand', effectiveType: 'character', baseBp: 4000 },
    },
  },
  {
    name: 'limitOverflowDestination',
    description:
      'Set this card-level field to sidelined to redirect only this card when chosen for hand or field-line limit cleanup. Ordinary removal effects and costs retain their destinations.',
    trigger: 'mandatory hand or line limit cleanup',
    consumers: ['hand limit discard', 'field displacement'],
    example: { limitOverflowDestination: 'sidelined' },
  },
  {
    name: 'allySidelineRemoval',
    description:
      'Add allySideline to optional removal to redirect a different matching allied character being sidelined on either line. Remove its exact Raid base with it, excluding unrelated attachments. Check the provider line with zoneCheck.',
    trigger: 'ally would be sidelined',
    consumers: ['departureReplacement'],
    example: {
      timing: 'continuous',
      conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
      departureReplacement: {
        destinationZone: 'removal',
        optional: true,
        allySideline: {
          affinity: 'Shishitoren',
          excludeName: 'Choji Tomiyama',
          includeRaidBase: true,
        },
      },
      actions: [],
    },
  },
  {
    name: 'optionalDepartureRemoval',
    description:
      'Use a continuous ability with conditions on its controller to offer a replacement before a battle or ability moves this card off the field. When limitOverflowDestination is sidelined, also offer removal before line displacement. Accepting redirects only this card to removal. Declining resumes the original move.',
    trigger: 'before field departure',
    consumers: ['departureReplacement'],
    example: {
      timing: 'continuous',
      departureReplacement: { destinationZone: 'removal', optional: true },
      actions: [],
    },
  },
  {
    name: 'departureReplacement',
    description:
      'A continuous departureReplacement grant redirects an opponent ability field departure to hand. It ignores field-line movement, already-to-hand moves, battle, own abilities and missing provenance. gainAbility duration controls expiry; departure clears the grant.',
    trigger: 'moveCard with opponent ability cause',
    consumers: ['gainAbility'],
    example: {
      departureReplacement: {
        destinationZone: 'hand',
        excludedDestinations: ['hand'],
        sourceOwner: 'opponent',
      },
    },
  },
  {
    name: 'historyProvenance',
    description:
      'sidelinedThisTurn/noSidelinedThisTurn filters match departure snapshots: name/excludeName/type, original zones, controller, anyOf and counts. Unsupported predicates are rejected by Zod. Unfiltered legacy boolean behavior remains. playedThisTurn.from matches recorded originalSourceZone, including deck cards staged through hand. Use countMode sourcePlay to filter only the triggering play of the source. Other origin checks remain turn-wide. playedThisTurn.cause matches recorded play provenance. Use rule for ordinary play and Raid. restedThisTurn cause/sourceOwner uses recorded ability controller and ability-cost provenance; attack rests do not match ability rests.',
    trigger: 'playedCard and cardRested events',
    consumers: ['historyCheck'],
    example: { type: 'historyCheck', value: 'playedThisTurn', from: 'deck' },
  },
  {
    name: 'candidatePlayEligibility',
    description:
      'Use fulfillsRequiredEnergy for the candidate effective energy requirement. canRaid checks Raid prerequisites and bases; modal choice evaluation also supplies raidAdmission for field-entry and play restrictions. Other callers must supply that callback for full admission. ignoreEnergy is a play-action policy, not an eligibility condition.',
    trigger: 'card restrictions',
    consumers: ['lastMovedCardMatch', 'playCard'],
    example: { restrictions: { fulfillsRequiredEnergy: true, canRaid: true } },
  },
  {
    name: 'lastMovedCardMatch',
    description:
      'A movement action can populate lastMovedCard, and later actions in the same actions array can gate on that card with lastMovedCardMatch.',
    trigger: 'moveToZone, reveal, and related movement actions',
    consumers: [
      'lastMovedCardMatch',
      'triggerAbility target:lastMovedCard',
      'dynamicValue source:lastMovedCard',
    ],
    example: {
      actions: [
        { type: 'moveToZone', target: 'choice', destinationZone: 'hand' },
        {
          type: 'triggerAbility',
          target: 'lastMovedCard',
          abilityTiming: 'onTrigger',
          conditions: [{ type: 'lastMovedCardMatch', restrictions: { type: 'event' } }],
        },
      ],
    },
  },
  {
    name: 'executeIfCount',
    description:
      'executeIfCount consumes the running result count from the immediately preceding relevant action; intervening actions can overwrite that count.',
    trigger: 'movement or selection actions that record lastActionResultCount',
    consumers: ['executeIfCount'],
    example: {
      actions: [
        {
          type: 'moveLookedCards',
          lookId: 'look-1',
          destination: 'hand',
          selectionMin: 0,
          selectionMax: 1,
        },
        { type: 'draw', count: 1, executeIfCount: { operator: '>=', value: 1 } },
      ],
    },
  },
  {
    name: 'choicesTopLevel',
    description:
      'Choices are a CardAbility field and may also be nested under a CardChoice. A selected parent pays its cost and executes its actions before offering its children in the same resolution, preserving saved results. Modal conversion preserves selected branches and their costs; noValidChoiceContinuation explicitly carries a previously selected next branch when all child options become invalid. Set resolveActionsBeforeChoice when top-level setup must precede branch selection. For up to one option, set minChoices 0 and maxChoices 1. For optional distinct picks per matching field card, use minChoices 0 and a fieldCount object as maxChoices. Omit restrictions.targetField or set it to self for this count. A pre-choice optional hand sideline can increase the limit to two using choiceCountUpgrade with its saved resultKey and maxChoices 2. Distinct picks resolve in printed order.',
    trigger: 'CardAbility choices',
    consumers: ['choice branch actions and conditions'],
    example: {
      timing: 'onPlayed',
      actions: [{ type: 'draw', count: 1 }],
      choices: [
        { id: 'option-a', description: 'A', actions: [{ type: 'draw', count: 1 }] },
        { id: 'option-b', description: 'B', actions: [] },
      ],
    },
  },
  {
    name: 'revealedEnergyComparison',
    description:
      'Compare two different owners’ publicly revealed top cards. Each owner chooses among distinct required energies once per reveal before the comparison. Missing snapshots fail. For a declared number, use savedScalarComparison with lookId to match a profile even after later draws.',
    trigger: 'compare the required energy of two revealed cards',
    consumers: ['draw', 'modifyBP'],
    example: {
      actions: [
        { type: 'lookAtTopDeck', lookId: 'mine', count: 1, visibility: 'reveal' },
        { type: 'placeRemainingLookedCards', lookId: 'mine', destination: 'bottom' },
        { type: 'lookAtTopDeck', lookId: 'theirs', deckOwner: 'opponent', count: 1, visibility: 'reveal' },
        { type: 'placeRemainingLookedCards', lookId: 'theirs', destination: 'bottom' },
        {
          type: 'draw',
          count: 1,
          conditions: [
            { type: 'revealedEnergyComparison', lookId: 'mine', otherLookId: 'theirs', operator: '>=' },
          ],
        },
      ],
    },
  },
  {
    name: 'revealedEnergyPattern',
    description:
      'Compare the full named public reveal at its exact count. Match any requested required-energy pattern. Consecutive values may appear in any order and cannot repeat.',
    trigger: 'required energy of all revealed cards',
    consumers: ['placeRemainingLookedCards', 'moveLookedCards'],
    example: {
      actions: [
        { type: 'lookAtTopDeck', lookId: 'shown', count: 3, visibility: 'reveal' },
        {
          type: 'placeRemainingLookedCards',
          lookId: 'shown',
          destination: 'hand',
          orderMode: 'keep',
          conditions: [
            {
              type: 'revealedEnergyPattern',
              lookId: 'shown',
              count: 3,
              patterns: ['allEqual', 'consecutive'],
            },
          ],
        },
        {
          type: 'moveLookedCards',
          lookId: 'shown',
          destination: 'hand',
          selectionMin: 1,
          selectionMax: 1,
        },
        {
          type: 'placeRemainingLookedCards',
          lookId: 'shown',
          destination: 'bottom',
          orderMode: 'chooseOrder',
        },
      ],
    },
  },
  {
    name: 'deckWindow',
    description:
      'Use lookAtTopDeck, moveLookedCards/playLookedCards, and placeRemainingLookedCards for deck windows. sourceEdge: bottom opens from the bottom of a deck and preserves the same visibility and decision rules. The draw action also accepts sourceEdge; absent means top. deckOwner selects the source and destinations. viewer selects who sees a private look. Both default independently to self relative to the resolver. Only deck sources accept opponent for either field. For sequential private looks, finish the first window before opening a distinct one with deckOwner and viewer set to opponent. decisionOwner: deckOwner lets that player submit its deck-window decision. On public reveals, moveLookedCards accepts decisionOwner: opponentOfDeckOwner for the selection only. For a private opponent deck window, viewer: deckOwner assigns both viewing and decisions to its deck owner. Window moves into hand record the actual origin and resolving ability. Window removals record their original zone and ability cause, then queue removal triggers behind the resolving ability. Selected cards are publicly revealed by default; selectedVisibility: private keeps an opponent-viewed hand entry private until it becomes public or changes zones.',
    trigger: 'lookAtTopDeck',
    consumers: [
      'moveLookedCards',
      'playLookedCards',
      'placeRemainingLookedCards',
      'useLookedCardsResult',
    ],
    example: {
      actions: [
        { type: 'lookAtTopDeck', lookId: 'look-1', count: 5, visibility: 'look' },
        {
          type: 'moveLookedCards',
          lookId: 'look-1',
          destination: 'hand',
          selectionMin: 0,
          selectionMax: 1,
        },
        {
          type: 'placeRemainingLookedCards',
          lookId: 'look-1',
          destination: 'bottom',
          orderMode: 'chooseOrder',
        },
      ],
    },
  },
  {
    name: 'raidActivation',
    description:
      'Raid cards need a mechanical onTrigger raid ability plus an isRaided-gated onPlayed activation with optional move-to-front choices.',
    trigger: 'onTrigger raid and onPlayed isRaided activation',
    consumers: ['isRaided', 'switchState', 'moveToZone choices'],
    example: {
      timing: 'onPlayed',
      conditions: [{ type: 'isRaided' }],
      actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      choices: [
        {
          id: 'move-to-front',
          description: 'Move to the front line.',
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
        },
        {
          id: 'stay-in-energy',
          description: 'Stay in the energy line.',
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
          actions: [],
        },
      ],
    },
  },
  {
    name: 'savedLineMoveGroup',
    description:
      'Choose one anchor with resultKey, then use sameLineAsSavedResult and excludeSavedResultKey to append an optional distinct character from its starting line. A simultaneous lineMove with restrictions.savedResultKey requires one move or swap outcome per saved source and commits all movement together without displacement.',
    trigger: 'move or swap a chosen character and an optional same-line partner together',
    consumers: ['chooseTarget', 'lineMove'],
    example: {
      type: 'lineMove',
      target: 'choice',
      mode: 'moveOrSwap',
      simultaneous: true,
      restrictions: {
        targetField: 'self',
        savedResultKey: 'pair',
        minSelection: 1,
        maxSelection: 2,
      },
    },
  },
  {
    name: 'intrinsicMovementRestriction',
    description:
      'Limit line changes to abilities of the controller (onlyByControllerAbility) or to this exact card’s own ability (onlyBySourceAbility). Choose one exception. An optional destinationZone narrows the restriction to one line. Play prohibitions are separate.',
    trigger: 'card intrinsicMovementRestriction',
    consumers: ['ordinary movement', 'moveToZone', 'lineMove', 'swap'],
    example: {
      intrinsicMovementRestriction: { onlyBySourceAbility: true, destinationZone: 'frontLine' },
    },
  },
  {
    name: 'prohibitedFieldEntryZones',
    description:
      'A card-level permanent self rule that forbids entry into the listed field lines. It is checked before costs, replacement UI, movement events, and action counts across normal play, effect movement, pending placement, deck-window placement, and swaps. Suppression applies only while the suppressed card is on its owner field.',
    trigger: 'card prohibitedFieldEntryZones',
    consumers: [
      'normal play',
      'moveToZone',
      'playCard',
      'lineMove',
      'swap',
      'deck-window placement',
    ],
    example: {
      prohibitedFieldEntryZones: ['energyLine'],
    },
  },
];

function registeredTypes(file: string, registry: string) {
  const filename = path.join(ROOT_DIR, 'src/game', file, 'index.ts');
  const source = ts.createSourceFile(
    filename,
    fs.readFileSync(filename, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText() !== registry || !declaration.initializer) continue;
      let value = declaration.initializer;
      while (ts.isSatisfiesExpression(value) || ts.isAsExpression(value)) value = value.expression;
      if (ts.isObjectLiteralExpression(value))
        return value.properties.map((property) => {
          if (
            (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
            (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
          )
            return property.name.text;
          throw new Error('Unsupported registry entry: ' + property.getText());
        });
    }
  }
  throw new Error('Missing registry: ' + registry);
}

export function matchesSnapshot(text: string, output: object): boolean {
  try {
    return isDeepStrictEqual(JSON.parse(text), output);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

export function main(): void {
  // These three deck-window choices are resolved interactively outside actionHandlers.
  const handlers = new Set(registeredTypes('actions', 'actionHandlers'));
  for (const type of ['moveLookedCards', 'playLookedCards', 'chooseLookedCardsDestination'])
    handlers.add(type);
  for (const type of ALL_ACTION_TYPES) {
    if (!handlers.has(type)) throw new Error('Missing engine action handler: ' + type);
  }
  const conditions = registeredTypes('effectResolver/conditions', 'CONDITION_REGISTRY');
  const actionFields = extractActionFields();
  const actionTypes = [...handlers].sort().map((type) => {
    const fieldShape = actionFields.get(type);
    if (!fieldShape) throw new Error(`No action schema shape found for capability '${type}'.`);
    return { type, ...fieldShape };
  });

  const conditionFields = extractConditionFields();
  const conditionTypes = conditions.sort().map((type) => {
    const fields = conditionFields.get(type);
    if (!fields) throw new Error(`No condition schema shape found for capability '${type}'.`);
    return { type, fields };
  });

  const output: EngineCapabilitiesFile = {
    digestSha256: createHash('sha256')
      .update(fs.readFileSync(ENGINE_DIGEST_PATH, 'utf8').replace(/\r\n/g, '\n'))
      .digest('hex'),
    actionTypes,
    conditionTypes,
    enums: extractEnums(),
    executionPatterns: EXECUTION_PATTERNS,
    invariants: extractInvariants(),
  };

  if (
    fs.existsSync(ENGINE_CAPABILITIES_PATH) &&
    matchesSnapshot(fs.readFileSync(ENGINE_CAPABILITIES_PATH, 'utf8'), output)
  ) {
    console.log('Engine capabilities match the digest and registered schemas.');
    return;
  }
  if (process.argv.includes('--check')) {
    throw new Error(
      'Stale engine capabilities. Review ENGINE_DIGEST.md and run yarn generate-capabilities.',
    );
  }
  fs.mkdirSync(path.dirname(ENGINE_CAPABILITIES_PATH), { recursive: true });
  fs.writeFileSync(ENGINE_CAPABILITIES_PATH, JSON.stringify(output, null, 2) + '\n');
  console.log(`Generated ${path.relative(ROOT_DIR, ENGINE_CAPABILITIES_PATH)}`);
}

export function extractEnums(): Record<string, string[]> {
  return {
    AbilityTiming: AbilityTimingSchema.options,
    TriggerType: TriggerTypeSchema.options,
    ActionType: [...ALL_ACTION_TYPES],
    ConditionType: ConditionTypeSchema.options,
    Zones: ZonesSchema.options,
    DestinationZone: ActionZonesSchema.options.flatMap((zone) =>
      'options' in zone ? [...zone.options] : [zone.value],
    ),
    TargetType: EffectTargetSchema.options,
    Duration: EffectDurationSchema.options,
    ReplacementEffectType: ReplacementEffectTypeSchema.options,
    CardColor: CardColorSchema.options,
    TopDeckDestination: TopDeckDestinationSchema.options,
    TopDeckVisibility: TopDeckVisibilitySchema.options,
    TopDeckOrderMode: TopDeckOrderModeSchema.options,
    TopDeckDeckOwner: TopDeckDeckOwnerSchema.options,
    DeckWindowDecisionOwner: DeckWindowDecisionOwnerSchema.options,
    TopDeckResultSource: TopDeckResultSourceSchema.options,
  };
}

// Field discovery across variants. A field is required here only when every
// branch requires it. The selected branch's schema still validates the input.
export function extractActionFields(): Map<string, Omit<CapabilityAction, 'type'>> {
  const fields = new Map<string, Omit<CapabilityAction, 'type'>>();
  function visit(schema: z.ZodType) {
    if (schema instanceof z.ZodUnion) {
      for (const option of schema.options) visit(option as z.ZodType);
      return;
    }
    if (!(schema instanceof z.ZodObject) || !(schema.shape.type instanceof z.ZodLiteral))
      throw new Error('Expected an action object with a literal type');
    const type = schema.shape.type.value;
    if (typeof type !== 'string') throw new Error('Expected a string action type');
    const requiredFields = ['type'];
    const optionalFields: string[] = [];
    for (const [key, field] of Object.entries(schema.shape)) {
      if (key === 'type') continue;
      if (!(field instanceof z.ZodType)) throw new Error('Missing schema for ' + key);
      (field.isOptional() ? optionalFields : requiredFields).push(key);
    }
    fields.set(type, mergeActionShapes(fields.get(type), { requiredFields, optionalFields }));
  }
  visit(CanonicalEffectActionSchema);
  visit(TopDeckActionSchema);
  return fields;
}

function mergeActionShapes(
  existing: Omit<CapabilityAction, 'type'> | undefined,
  next: Omit<CapabilityAction, 'type'>,
): Omit<CapabilityAction, 'type'> {
  if (!existing) return next;
  const existingRequired = new Set(existing.requiredFields);
  const nextRequired = new Set(next.requiredFields);
  const requiredFields = [...existingRequired].filter((field) => nextRequired.has(field));
  const allFields = new Set([
    ...existing.requiredFields,
    ...existing.optionalFields,
    ...next.requiredFields,
    ...next.optionalFields,
  ]);
  const optionalFields = [...allFields].filter((field) => !requiredFields.includes(field));
  return { requiredFields, optionalFields };
}

export function extractConditionFields(): Map<string, string[]> {
  const fields = new Map<string, string[]>();
  for (const schema of [
    ...NonRecursiveCardConditionSchemaOptions,
    createAnyOfConditionSchema(CardConditionSchema),
  ]) {
    fields.set(schema.shape.type.value, Object.keys(schema.shape));
  }
  return fields;
}

export function extractInvariants(): string[] {
  const text = fs.readFileSync(ENGINE_DIGEST_PATH, 'utf8').replaceAll('\r\n', '\n');
  const section = text.split(/^## Raid Card Invariants$/m)[1]?.split(/^(?:---|#{1,3} )/m)[0];
  const lines = section?.split('\n').map((line) => line.trim()) ?? [];
  if (!lines.some((line) => /^\d+\.\s/.test(line))) {
    throw new Error('Missing numbered Raid Card Invariants in ENGINE_DIGEST.md');
  }
  return lines.filter((line) => /^(?:\d+\.|-)\s/.test(line));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
