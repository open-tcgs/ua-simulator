import { useCallback, useEffect, useState } from 'react';
import type { CardFramePresentation } from './cardFramePresentation';

type SettledCardFaceState = {
  face: 'front' | 'back';
  sleeveUrl?: string;
};

function resolveBackSleeveUrl(
  presentation: CardFramePresentation,
  settled: SettledCardFaceState,
): string | undefined {
  if (presentation.face === 'back') return presentation.sleeveUrl;
  if (settled.face === 'back') return settled.sleeveUrl;
  return presentation.sleeveUrl;
}

export function useCardFacePresentation(
  presentation: CardFramePresentation,
  reducedMotion: boolean,
) {
  const [settledState, setSettledState] = useState<SettledCardFaceState>(() => ({
    face: presentation.face,
    sleeveUrl: presentation.face === 'back' ? presentation.sleeveUrl : undefined,
  }));

  const faceDown = presentation.face === 'back';
  let currentSettled = settledState;

  // Hiding must synchronously discard the prior front presentation.
  if (faceDown && (settledState.face === 'front' || settledState.sleeveUrl !== presentation.sleeveUrl)) {
    currentSettled = { face: 'back', sleeveUrl: presentation.sleeveUrl };
    setSettledState(currentSettled);
  }

  const isRevealing =
    !reducedMotion && presentation.face === 'front' && currentSettled.face === 'back';

  const settlePresentation = useCallback(() => {
    setSettledState((current) => (current.face === 'front' ? current : { face: 'front' }));
  }, []);

  useEffect(() => {
    if (reducedMotion && presentation.face === 'front' && currentSettled.face === 'back') {
      settlePresentation();
    }
  }, [presentation.face, currentSettled.face, reducedMotion, settlePresentation]);

  return {
    faceDown,
    isRevealing,
    shouldRenderBack: faceDown || isRevealing,
    backSleeveUrl: resolveBackSleeveUrl(presentation, currentSettled),
    settlePresentation,
  };
}
