import type { GameState } from '../../types/gameState/state';

export type Attribute = 'bp' | 'requiredEnergy' | 'energyGeneration' | 'apCost';

export interface AttributeRead {
  attribute: Attribute;
  cardId: string;
  scope?: string;
}

export class CircularAttributeRead extends Error {
  constructor(readonly path: readonly AttributeRead[]) {
    super(
      `Circular attribute read: ${path.map(({ attribute, cardId }) => `${attribute}:${cardId}`).join(' → ')}`,
    );
  }
}

// A stack exists only for the lifetime of a synchronous query. Legacy engine
// callbacks use the same stack when they call the public attribute adapters.
const activeReads = new WeakMap<
  GameState,
  {
    stack: AttributeRead[];
    reportCycle?: (path: readonly AttributeRead[]) => void;
  }
>();

export function evaluateAttributeRead<T>(
  state: GameState,
  read: AttributeRead,
  evaluate: () => T,
  resolveCycle?: () => T,
  reportCycle?: (path: readonly AttributeRead[]) => void,
): T {
  const session = activeReads.get(state) ?? { stack: [], reportCycle };
  const { stack } = session;
  const previous = stack.findIndex(
    (entry) =>
      entry.attribute === read.attribute &&
      entry.cardId === read.cardId &&
      entry.scope === read.scope,
  );
  if (previous !== -1) {
    const path = [...stack.slice(previous), read];
    session.reportCycle?.(path);
    if (resolveCycle) return resolveCycle();
    throw new CircularAttributeRead(path);
  }

  activeReads.set(state, session);
  stack.push(read);
  try {
    return evaluate();
  } finally {
    stack.pop();
    if (stack.length === 0) activeReads.delete(state);
  }
}

// Diagnostic reads retain their full call paths.
export function activeAttributeReadsForMemo(state: GameState): readonly AttributeRead[] | undefined {
  const session = activeReads.get(state);
  return session?.reportCycle ? undefined : session?.stack ?? [];
}

export function combineAttribute(attribute: Attribute, base: number, deltas: readonly number[]) {
  if (attribute === 'energyGeneration') {
    return deltas.reduce((total, delta) => total + delta, base);
  }
  const total = base + deltas.reduce((sum, delta) => sum + delta, 0);
  return attribute === 'requiredEnergy' || attribute === 'apCost' ? Math.max(0, total) : total;
}
