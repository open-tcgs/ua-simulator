/** Native AP ramp: Turn 1 is setup; the first active turn is Turn 2. */
export function getApAmountForTurn(turn: number, isStartingPlayer: boolean) {
  const gameTurn = turn - 1;
  const round = Math.ceil(gameTurn / 2) || 1;
  let apAmount = round;
  if (!isStartingPlayer && round === 1) {
    apAmount = 2;
  }
  return Math.min(3, apAmount);
}
