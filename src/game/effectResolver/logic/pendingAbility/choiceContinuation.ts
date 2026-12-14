import { CardChoice } from '@core-types';

/**
 * Builds a branch tree for choices that have already been selected by a
 * choose-two/choose-all conversion. Each selected branch runs in order;
 * nested choices remain interactive before the next selected branch starts.
 */
export function buildSequentialChoiceChain(branches: CardChoice[]): CardChoice {
  const [first, ...rest] = branches;
  if (!first) throw new Error('buildSequentialChoiceChain requires at least one branch');

  const continuation = rest.length ? buildSequentialChoiceChain(rest) : undefined;
  return attachContinuation(
    { ...first, conditions: undefined, noValidChoiceContinuation: undefined },
    continuation,
  );
}

function attachContinuation(branch: CardChoice, continuation: CardChoice | undefined): CardChoice {
  if (branch.choices?.length) {
    return {
      ...branch,
      choices: branch.choices.map((child) => attachContinuation(child, continuation)),
      ...(continuation ? { noValidChoiceContinuation: continuation } : {}),
    };
  }

  if (!continuation) return branch;
  return {
    ...branch,
    choices: [continuation],
    noValidChoiceContinuation: continuation,
  };
}
