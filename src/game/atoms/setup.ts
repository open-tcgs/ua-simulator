import type { PreGame } from '../../types/gameState';

/**
 * Calculates the winner of the turn order roll based on high/low preference.
 */
export const calculateTurnOrderWinner = (
  p1Roll: number,
  p2Roll: number,
  p1HighLow: PreGame['p1HighLow'],
  p1Id: string,
  p2Id: string,
): string => {
  const p1WinsHigh = p1Roll >= p2Roll;
  const p1WinsLow = p1Roll <= p2Roll;
  const p1Wins = p1HighLow === 'low' ? p1WinsLow : p1WinsHigh;

  return p1Wins ? p1Id : p2Id;
};
