import { ReactNode, FC } from 'react';
import { createPortal } from 'react-dom';
import { Layers } from 'lucide-react';
import { useResolutionOverlayOutletRegistration } from './ResolutionPortalContext';
import styles from './BoardShell.module.css';

type BoardShellProps = {
  opponentHandLength: number;
  opponentHand: ReactNode;
  backgroundTexture?: ReactNode;
  hasInlineHandPrompt?: boolean;
  children: ReactNode;
  hand: ReactNode;
};

export const BoardShell: FC<BoardShellProps> = ({
  opponentHandLength,
  opponentHand,
  backgroundTexture,
  hasInlineHandPrompt = false,
  children,
  hand,
}) => {
  const setResolutionOutlet = useResolutionOverlayOutletRegistration();

  const peripheralPortal = (
    <div data-testid="board-peripheral-portal" className={styles.peripheralPortal}>
      <div data-testid="resolution-frame" data-resolution-dialog-frame className={styles.resolutionFrame}>
        <div
          ref={setResolutionOutlet}
          data-testid="resolution-overlay-root"
          className={styles.resolutionOutlet}
        />
        <div data-testid="board-hand-portal" className={styles.handPortal}>
          <div className="h-full pointer-events-auto">{hand}</div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div
        data-testid="board-shell"
        data-inline-hand-prompt={hasInlineHandPrompt ? 'true' : 'false'}
        className={`${styles.shell} relative flex w-full flex-col overflow-hidden bg-[#030712] text-white`}
      >
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(17,24,39,0.5),rgba(3,7,18,1))]" />
        {backgroundTexture}

        <div
          data-testid="opponent-hand-rest"
          className={`${styles.opponentHandRest} pointer-events-none left-0 right-0 top-0 bg-gradient-to-b from-[#030712] via-[#030712]/80 to-transparent`}
        >
          <div className={styles.opponentHandTray}>
            <div className="pointer-events-auto">
              {opponentHand}
            </div>
            <div
              data-testid="opponent-hand-count"
              role="status"
              className={styles.opponentHandCount}
            >
              <Layers aria-hidden="true" size={12} />
              <span className="sr-only">Opponent hand: </span>
              {opponentHandLength}
            </div>
          </div>
        </div>

        <div
          data-testid="board-scroll-region"
          className={`${styles.fieldRegion} relative flex min-h-0 flex-1 flex-col overflow-hidden`}
        >
          {children}
        </div>
        <div
          data-testid="board-hand-row"
          className={`${styles.handRow} relative z-[350] flex shrink-0 items-end justify-center`}
        />
      </div>
      {typeof document === 'undefined'
        ? peripheralPortal
        : createPortal(peripheralPortal, document.body)}
    </>
  );
};
