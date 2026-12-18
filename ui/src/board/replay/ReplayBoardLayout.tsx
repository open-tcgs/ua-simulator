import type { ReactNode } from 'react';
import styles from './ReplayBoardLayout.module.css';

export function ReplayBoardLayout({
  header,
  opponentHand,
  backgroundTexture,
  hand,
  children,
}: {
  header: ReactNode;
  opponentHand: ReactNode;
  backgroundTexture?: ReactNode;
  hand: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.surface} data-testid="board-shell">
      {backgroundTexture}
      <header className={styles.header}>
        <div className={styles.controls} role="group" aria-label="Match controls">
          {header}
        </div>
      </header>
      <div className={styles.opponentHand}>
        <div>{opponentHand}</div>
      </div>
      <div className={styles.scrollRegion} data-testid="board-scroll-region">
        <div className={styles.viewport} data-testid="board-field-viewport">
          <div className={styles.field} data-testid="board-field-layout">
            {children}
          </div>
        </div>
      </div>
      <div className={styles.hand} data-testid="board-hand-row">
        {hand}
      </div>
    </div>
  );
}
