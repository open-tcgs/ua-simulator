export type CardFrameMode = 'board' | 'hand' | 'inspector' | 'drag' | 'flight';

/** Face-down frames receive only sleeve metadata, never a card identity. */
export type CardFramePresentation =
  | { face: 'back'; sleeveUrl?: string }
  | { face: 'front'; sleeveUrl?: string; publicProxyId?: string };
