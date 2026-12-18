import type { ReactNode } from 'react';
import styles from './Playmat.module.css';

type Owner = 'player' | 'opponent';

export function PlaymatView({
  owner,
  isActivePlayer = false,
  resourceRail,
  peripheralRail,
  children,
}: {
  owner: Owner;
  isActivePlayer?: boolean;
  resourceRail: ReactNode;
  peripheralRail: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      data-testid={owner + '-playmat'}
      data-owner={owner}
      data-active-player={isActivePlayer ? 'true' : 'false'}
      className={styles.playmat}
    >
      {resourceRail}
      <div data-testid={owner + '-tactical-core'} className={styles.tacticalCore}>
        {children}
      </div>
      {peripheralRail}
    </div>
  );
}

export function TacticalRow({ children }: { children: ReactNode }) {
  return <div className={styles.tacticalRow}>{children}</div>;
}
