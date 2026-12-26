export type PresentationSpeed = 'relaxed' | 'standard' | 'fast';

export const PRESENTATION_SPEED_STORAGE_KEY = 'ua-presentation-speed';

export function getPresentationSpeed(): PresentationSpeed {
  if (typeof window === 'undefined') return 'standard';
  try {
    const stored = window.localStorage?.getItem(PRESENTATION_SPEED_STORAGE_KEY);
    return stored === 'relaxed' || stored === 'fast' ? stored : 'standard';
  } catch {
    return 'standard';
  }
}

export function setPresentationSpeed(speed: PresentationSpeed) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(PRESENTATION_SPEED_STORAGE_KEY, speed);
  } catch {
    // Presentation remains usable when browser preferences cannot be saved.
  }
}

function scaled(milliseconds: number): number {
  const multiplier = { relaxed: 1.2, standard: 1, fast: 0.75 }[getPresentationSpeed()];
  return Math.round(milliseconds * multiplier);
}

export const presentationTiming = {
  get instant() {
    return scaled(80);
  },
  get micro() {
    return scaled(160);
  },
  get settle() {
    return scaled(240);
  },
  get travel() {
    return scaled(320);
  },
  get flip() {
    return scaled(380);
  },
  get impact() {
    return scaled(320);
  },
  get hold() {
    return scaled(560);
  },
  get lifeRevealHold() {
    return scaled(1000);
  },
};

export function getBoundedStaggerMs(cardCount: number): number {
  return scaled(Math.min(70, 350 / Math.max(1, cardCount - 1)));
}
