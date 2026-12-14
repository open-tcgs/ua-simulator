import type { Plugin } from 'boardgame.io';
import { GameMethod } from 'boardgame.io/core';
import type { KeywordEntry } from '../../types/primitives/keywords';
import type { GameState } from '../../types/gameState/state';
import type { CardInstance } from '../atoms/runtimeCard';
import { getPassiveAbilities } from '../effectResolver/queries/liveEffectProviders';

function* getDeclaredKeywords(G: GameState, card: CardInstance) {
  for (const { actions } of getPassiveAbilities(card, G)) {
    for (const action of actions ?? []) {
      if (action.type === 'gainKeyword' && typeof action.keyword === 'string') yield action.keyword;
    }
  }
}

function resolvedPortion(entry: KeywordEntry): KeywordEntry | undefined {
  if (entry.grantedValue === undefined) return entry.duration ? entry : undefined;
  return entry.value === entry.grantedValue ? entry : { ...entry, value: entry.grantedValue };
}

function normalizeCard(G: GameState, card: CardInstance): CardInstance {
  const stored = card.tempKeywords;
  if (!stored || Object.keys(stored).length === 0) return card;

  let keywords = stored;
  for (const keyword of getDeclaredKeywords(G, card)) {
    const entry = keywords[keyword];
    if (!entry) continue;
    const resolved = resolvedPortion(entry);
    if (resolved === entry) continue;
    if (keywords === stored) keywords = { ...stored };
    if (resolved) keywords[keyword] = resolved;
    else delete keywords[keyword];
  }
  return keywords === stored ? card : { ...card, tempKeywords: keywords };
}

function normalizeLine(G: GameState, line: CardInstance[]): CardInstance[] {
  let result = line;
  line.forEach((card, index) => {
    if (!card) return;
    const normalized = normalizeCard(G, card);
    if (normalized === card) return;
    if (result === line) result = [...line];
    result[index] = normalized;
  });
  return result;
}

function normalizeField(G: GameState, field: GameState['playerField']) {
  const frontLine = normalizeLine(G, field.frontLine);
  const energyLine = normalizeLine(G, field.energyLine);
  if (frontLine === field.frontLine && energyLine === field.energyLine) return field;
  return { ...field, frontLine, energyLine };
}

/** Drop recoverable cache residue from saves before reading live keyword providers. */
export function normalizeLegacyLiveKeywords(G: GameState): GameState {
  const playerField = normalizeField(G, G.playerField);
  const playerTwoField = normalizeField(G, G.playerTwoField);
  if (playerField === G.playerField && playerTwoField === G.playerTwoField) return G;
  return { ...G, playerField, playerTwoField };
}

/** Boardgame.io supplies authoritative state to moves. This wrapper stores no plugin data. */
export const LegacyKeywordStatePlugin: Plugin<unknown, unknown, GameState> = {
  name: 'legacy-keyword-state',
  fnWrap:
    (move, method) =>
    (context, ...args) => {
      if (method !== GameMethod.MOVE) return move(context, ...args);
      const normalized = normalizeLegacyLiveKeywords(context.G);
      return move(normalized === context.G ? context : { ...context, G: normalized }, ...args);
    },
};
