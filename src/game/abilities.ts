import type { CardAbility } from '@core-types';
import type { TriggerType } from '../types/abilities/triggerType';
import type { CardDefinition } from '../types/card/publicTypes';

export function createApRestand(cardId: string, value: number): CardAbility {
  return {
    id: `ap-restand-${cardId}`,
    timing: 'onPlayed',
    description: `Restand ${value} AP`,
    actions: [{ type: 'restandAp', count: value }],
  };
}

export function createDrawSidelineAbility(cardId: string): CardAbility {
  return {
    id: `draw-sideline-${cardId}`,
    timing: 'onPlayed',
    description: 'When Played; Draw 1, Sideline 1',
    actions: [
      { type: 'draw', count: 1 },
      { type: 'sideline', target: 'choice', count: 1, restrictions: { zones: ['hand'] } },
    ],
  };
}

export function createActivateMainDrawSidelineAbility(cardId: string): CardAbility {
  return {
    id: `activate-main-draw-sideline-${cardId}`,
    timing: 'activateMain',
    description: 'Activate Main: Draw 1, Sideline 1',
    oncePerTurn: true,
    cost: {
      resting: true,
    },
    actions: [
      { type: 'draw', count: 1 },
      { type: 'sideline', target: 'choice', count: 1, restrictions: { zones: ['hand'] } },
    ],
  };
}

export function createSidelineCountImpactAbility(cardId: string): CardAbility {
  return {
    id: `sideline-count-impact-${cardId}`,
    timing: 'duringYourTurn',
    description: 'If you have 15+ in sideline, gain Impact (1)',
    conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
    actions: [{ type: 'gainKeyword', target: 'self', keyword: 'impact' }],
  };
}

export function createSidelineOthersDrawAbility(cardId: string): CardAbility {
  return {
    id: `sideline-others-draw-${cardId}`,
    timing: 'onPlayed',
    description: 'You may sideline any number of other characters on your field, draw that many',
    optional: true,
    actions: [
      {
        type: 'sideline',
        target: 'choice',
        restrictions: { excludeSource: true, type: 'character', maxSelection: 8 },
      },
      { type: 'draw' },
    ],
  };
}

export function createConditionalHandPlayAbility(cardId: string): CardAbility {
  return {
    id: `conditional-hand-play-${cardId}`,
    timing: 'activateMain',
    oncePerTurn: true,
    optional: true,
    description: 'Play purple card from hand if sidelined by this card',
    conditions: [{ type: 'historyCheck', value: 'sidelinedByThisCardThisTurn' }],
    actions: [
      {
        type: 'playCard',
        playState: 'resting',
        target: 'choice',
        zones: ['hand'],
        restrictions: {
          color: ['purple'],
          energyMax: 3,
          apMax: 1,
          type: 'character',
          maxSelection: 1,
        },
      },
    ],
  };
}

export function createSidelineAbility(
  cardId: string,
  options: { bpMax?: number; boostedBpMax?: number; conditionCardName?: string } = {},
): CardAbility {
  const bpMax = options.bpMax ?? 3000;
  const boostedBpMax = options.boostedBpMax ?? 6000;
  const conditionCardName = options.conditionCardName ?? 'Link Bot';

  return {
    id: `sideline-${cardId}`,
    timing: 'onPlayed',
    description: `Sideline an opponent front line character with ${bpMax} or less BP, if ${conditionCardName} is on the field, ${boostedBpMax} BP instead.`,
    actions: [
      {
        type: 'sideline',
        target: 'opponentChoice',
        restrictions: {
          zones: ['frontLine'],
          bpMax,
          maxSelection: 1,
        },
        conditionalRestrictions: [
          {
            conditions: [{ type: 'cardExists', targetCardName: conditionCardName }],
            restrictions: {
              bpMax: boostedBpMax,
            },
          },
        ],
      },
    ],
  };
}

export function createDrawAndPlayCharacterAbility(cardId: string): CardAbility {
  return {
    id: `draw-and-play-character-${cardId}`,
    timing: 'onPlayed',
    description: 'Draw 1, then play 1 purple char (1 AP, no Raid) from hand active',
    actions: [
      { type: 'draw', count: 1 },
      {
        type: 'playCard',
        playState: 'active',
        target: 'choice',
        zones: ['hand'],
        restrictions: {
          color: ['purple'],
          apMax: 1,
          type: 'character',
          excludeRaid: true,
          maxSelection: 1,
        },
      },
    ],
  };
}

export function createSidelineAndTriggerOnPlayedAbility(cardId: string): CardAbility {
  return {
    id: `sideline-and-trigger-played-${cardId}`,
    timing: 'activateMain',
    oncePerTurn: true,
    conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
    description: 'Activate Main: Sideline one other front line char to trigger When Played',
    actions: [
      {
        type: 'sideline',
        target: 'choice',
        restrictions: { excludeSource: true, zones: ['frontLine'], maxSelection: 1 },
      },
      { type: 'triggerAbility', abilityTiming: 'onPlayed' },
    ],
  };
}

// Trigger abilities
export function createOnTriggerDrawAbility(cardId: string): CardAbility {
  return {
    id: `trigger-draw-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'draw',
    description: 'Draw a card.',
    actions: [{ type: 'draw', count: 1 }],
  };
}

export function createOnTriggerRaidAbility(cardId: string): CardAbility {
  return {
    id: `trigger-raid-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'raid',
    description:
      'Add this card to your hand, or if you have the required energy, perform Raid with it.',
    // Raid prevalidation checks matching energy and discounts per eligible base.
    actions: [
      {
        type: 'raid',
        target: 'choice',
        restrictions: {
          matchesRaidSource: true,
          zones: ['frontLine', 'energyLine'],
          maxSelection: 1,
        },
      },
    ],
  };
}

export function createOnTriggerActiveAbility(cardId: string): CardAbility {
  return {
    id: `trigger-active-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'active',
    description:
      'Choose one character on your field and switch it to active. It gains 3000 BP until the end of the turn.',
    actions: [
      {
        type: 'switchState',
        target: 'choice',
        state: 'active',
        count: 1,
        restrictions: {
          type: 'character',
          targetField: 'self',
          zones: ['frontLine', 'energyLine'],
          minSelection: 1,
          maxSelection: 1,
        },
      },
      { type: 'modifyBP', target: 'lastChosen', amount: 3000, duration: 'turn' },
    ],
  };
}

export function createOnTriggerGetAbility(cardId: string): CardAbility {
  return {
    id: `trigger-get-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'get',
    description: 'Add this card to your hand.',
    actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
  };
}

function getYellowTrigger(cardId: string): CardAbility {
  return {
    id: `trigger-yellow-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'color',
    description:
      "Choose one character on your opponent's front line and switch it to resting. It will remain set to resting the next time it would be switched to active.",
    actions: [
      {
        type: 'switchState',
        target: 'opponentChoice',
        state: 'freeze',
        restrictions: { type: 'character', zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
      },
    ],
  };
}

function getBlueTrigger(cardId: string): CardAbility {
  return {
    id: `trigger-blue-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'color',
    description:
      "Choose one character with 3500 or less BP on your opponent's front line and return it to their hand.",
    actions: [
      {
        type: 'moveToZone',
        target: 'opponentChoice',
        destinationZone: 'hand',
        restrictions: {
          type: 'character',
          zones: ['frontLine'],
          bpMax: 3500,
          minSelection: 1,
          maxSelection: 1,
        },
      },
    ],
  };
}

function getRedTrigger(cardId: string): CardAbility {
  return {
    id: `trigger-red-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'color',
    description:
      "Choose one character with 2500 or less BP on your opponent's front line and sideline it.",
    actions: [
      {
        type: 'sideline',
        target: 'opponentChoice',
        restrictions: {
          type: 'character',
          zones: ['frontLine'],
          bpMax: 2500,
          minSelection: 1,
          maxSelection: 1,
        },
      },
    ],
  };
}

function getGreenTrigger(cardId: string): CardAbility {
  return {
    id: `trigger-green-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'color',
    description:
      'Play one green character card with 2 or less required energy and 1 AP cost from your hand set to active onto your field.',
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        playState: 'active',
        zones: ['hand'],
        minSelection: 1,
        maxSelection: 1,
        restrictions: {
          color: ['green'],
          energyMax: 2,
          apMin: 1,
          apMax: 1,
          type: 'character',
          excludeSource: true,
        },
      },
    ],
  };
}

function getPurpleTrigger(cardId: string): CardAbility {
  return {
    id: `trigger-purple-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'color',
    description:
      'Play one purple character card with 2 or less required energy and 1 AP cost from your sideline set to active onto your front line.',
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        playState: 'active',
        minSelection: 1,
        maxSelection: 1,
        zones: ['sidelined'],
        destinationZone: 'frontLine',
        restrictions: {
          color: ['purple'],
          energyMax: 2,
          apMin: 1,
          apMax: 1,
          type: 'character',
        },
      },
    ],
  };
}

export function createOnTriggerColorAbility(
  cardId: string,
  color: CardDefinition['color'],
): CardAbility {
  switch (color) {
    case 'yellow':
      return getYellowTrigger(cardId);
    case 'blue':
      return getBlueTrigger(cardId);
    case 'red':
      return getRedTrigger(cardId);
    case 'green':
      return getGreenTrigger(cardId);
    case 'purple':
      return getPurpleTrigger(cardId);
  }
}

export function createOnTriggerFinalAbility(cardId: string): CardAbility {
  return {
    id: `trigger-final-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'final',
    description: 'If you have no life, place the top card of your deck into your life.',
    conditions: [{ type: 'lifeCount', operator: '==', value: 0 }],
    actions: [{ type: 'draw', destinationZone: 'life', count: 1 }],
  };
}

export function createOnTriggerSpecialAbility(cardId: string): CardAbility {
  return {
    id: `trigger-special-${cardId}`,
    timing: 'onTrigger',
    triggerType: 'special',
    description: "Choose one character on your opponent's front line and sideline it.",
    actions: [
      {
        type: 'sideline',
        target: 'opponentChoice',
        restrictions: { type: 'character', zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
      },
    ],
  };
}

/** Construct the printed life trigger using the same rules for every catalog. */
export function createOnTriggerAbility(
  type: TriggerType,
  color: CardDefinition['color'],
  id: string,
): CardAbility {
  switch (type) {
    case 'active':
      return createOnTriggerActiveAbility(id);
    case 'color':
      return createOnTriggerColorAbility(id, color);
    case 'draw':
      return createOnTriggerDrawAbility(id);
    case 'final':
      return createOnTriggerFinalAbility(id);
    case 'special':
      return createOnTriggerSpecialAbility(id);
    case 'raid':
      return createOnTriggerRaidAbility(id);
    case 'get':
      return createOnTriggerGetAbility(id);
  }
}
