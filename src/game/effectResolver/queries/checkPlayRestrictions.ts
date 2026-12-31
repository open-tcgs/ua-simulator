import type { CardDefinition } from '../../../types/card/publicTypes';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
import { logger } from '@engine/utils';
import { conditionsMet } from './conditions';
import { canEnterFieldZone } from './canEnterFieldZone';
import { getPlayerField } from './getPlayerField';
import { isAbilitySuppressed } from './isAbilitySuppressed';
import { matchesRestrictions } from './matchesRestrictions';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';

type PlayRestriction = NonNullable<CardDefinition['playRestrictions']>[number];

function appliesToTargetZone(
  restrictionZone: 'frontLine' | 'energyLine' | 'any',
  targetZone: 'frontLine' | 'energyLine' | 'any',
): boolean {
  return restrictionZone === 'any' || restrictionZone === targetZone;
}

function appliesToPlaySource(
  restrictionSource: 'normal' | 'normalOnly' | 'raid' | undefined,
  playAsRaid = false,
  playMode: 'normal' | 'effect' = 'normal',
): boolean {
  if (restrictionSource === 'normal') return !playAsRaid;
  if (restrictionSource === 'normalOnly') return !playAsRaid && playMode !== 'effect';
  if (restrictionSource === 'raid') return playAsRaid;
  return true;
}

function shouldCheckRestriction(
  restriction: PlayRestriction,
  targetZone: 'frontLine' | 'energyLine' | 'any',
  playAsRaid: boolean,
  playMode: 'normal' | 'effect' = 'normal',
): boolean {
  return (
    appliesToTargetZone(restriction.zone, targetZone) &&
    appliesToPlaySource(restriction.source, playAsRaid, playMode) &&
    !restriction.playState
  );
}

function restrictionFails(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine' | 'any',
  options?: { playAsRaid?: boolean; playMode?: 'normal' | 'effect'; forMovement?: boolean },
): string | null {
  if (isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G)) return null;

  const failedRestriction = (resolveCardDefinition(card).playRestrictions ?? []).find(
    (restriction) =>
      shouldCheckRestriction(
        restriction,
        targetZone,
        Boolean(options?.playAsRaid),
        options?.playMode,
      ) &&
      !(options?.forMovement && restriction.source) &&
      !conditionsMet(G, restriction, card.gameCardId, playerId),
  );
  return failedRestriction?.conditions?.[0]?.type ?? null;
}

export function checkPlayRestrictions(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine' | 'any',
  options?: { playAsRaid?: boolean; playMode?: 'normal' | 'effect'; forMovement?: boolean },
): boolean {
  if (!options?.forMovement && !checkFieldPlayRestrictions(G, card, playerId)) {
    logger.debug(`[REJECT] ${resolveCardDefinition(card).name}: Field-owned play restriction failed`);
    return false;
  }
  const conditionType = restrictionFails(G, card, playerId, targetZone, options);
  if (conditionType) {
    logger.debug(
      `[REJECT] ${resolveCardDefinition(card).name}: Restriction failed (${conditionType} in zone ${targetZone})`,
    );
    return false;
  }

  return true;
}

/** A full line is still a legal destination and can open a replacement prompt. */
export function getEffectPlayValidDestinations(
  G: GameState,
  card: CardInstance,
  playerId: string,
  isRaid: boolean,
  autoPlacement?: 'frontLine' | 'energyLine',
): Array<'frontLine' | 'energyLine'> {
  if (isRaid || resolveCardDefinition(card).type === 'event') return [];

  const candidates = autoPlacement ? [autoPlacement] : (['frontLine', 'energyLine'] as const);
  return candidates.filter(
    (destination) =>
      !(resolveCardDefinition(card).type === 'site' && destination === 'frontLine') &&
      checkPlayRestrictions(G, card, playerId, destination, { playMode: 'effect' }) &&
      canEnterFieldZone(G, card, playerId, destination),
  );
}

/** Checks printed front-line admission for movement, without requiring a manual move. */
export function canMoveToFrontLine(G: GameState, card: CardInstance, playerId: string): boolean {
  if (resolveCardDefinition(card).type === 'site') return false;
  if (
    resolveCardDefinition(card).type === 'character' &&
    !isCardAbilitiesSuppressed(card, G) &&
    !isCardBaseSuppressed(card, G) &&
    resolveCardDefinition(card).canMoveToFrontLine === false
  ) {
    return false;
  }
  return checkPlayRestrictions(G, card, playerId, 'frontLine', { forMovement: true });
}

/** Checks field-owned prohibitions against an incoming card being played. */
export function checkFieldPlayRestrictions(
  G: GameState,
  card: CardInstance,
  playerId: string,
): boolean {
  const field = getPlayerField(G, playerId);
  const sources = [...field.frontLine, ...field.energyLine];
  return !sources.some(
    (source) =>
      !isCardBaseSuppressed(source, G) &&
      !isAbilitySuppressed(source, 'continuous', G, 'card') &&
      (resolveCardDefinition(source).fieldPlayRestrictions ?? []).some((restriction) =>
        matchesRestrictions(card, restriction, {
          G,
          playerId,
          sourceCardId: source.gameCardId,
          skipProtectionCheck: true,
        }),
      ),
  );
}
