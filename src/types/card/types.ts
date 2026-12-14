export type RecursiveCardNode<TBase> = TBase & {
  cardsUnder?: RecursiveCardNode<TBase>[];
};
