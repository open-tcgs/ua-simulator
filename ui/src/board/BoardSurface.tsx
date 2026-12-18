import type { ReactNode } from 'react';
import { ResolutionPortalProvider } from './ResolutionPortalContext';
import { BoardShell } from './BoardShell';
import { MainFieldContainer } from './MainFieldContainer';

export interface BoardSurfaceProps {
  opponentHandLength: number;
  opponentHand: ReactNode;
  hand: ReactNode;
  hasInlineHandPrompt?: boolean;
  backgroundTexture?: ReactNode;
  commandBar?: ReactNode;
  commandDock?: ReactNode;
  tableFlipToken?: number;
  children: ReactNode;
}

/** Presentation only. The host projects public state and owns moves, assets and services. */
export function BoardSurface({
  opponentHandLength, opponentHand, hand, hasInlineHandPrompt, backgroundTexture,
  commandBar, commandDock, tableFlipToken, children,
}: BoardSurfaceProps) {
  return (
    <ResolutionPortalProvider>
      <BoardShell
        opponentHandLength={opponentHandLength}
        opponentHand={opponentHand}
        hand={hand}
        hasInlineHandPrompt={hasInlineHandPrompt}
        backgroundTexture={backgroundTexture}
      >
        <MainFieldContainer commandBar={commandBar} commandDock={commandDock} tableFlipToken={tableFlipToken}>
          {children}
        </MainFieldContainer>
      </BoardShell>
    </ResolutionPortalProvider>
  );
}
