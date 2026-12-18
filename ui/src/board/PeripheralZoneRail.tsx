import { ReactNode, FC } from 'react';
import styles from './PeripheralZoneRail.module.css';

type Owner = 'player' | 'opponent';
type PublicZoneKind = 'deck' | 'sideline' | 'removal';

type PeripheralZoneRailProps = {
  owner: Owner;
  deck: ReactNode;
  sideline: ReactNode;
  removal: ReactNode;
};

type ResourceZoneRailProps = {
  owner: Owner;
  ap: ReactNode;
  life: ReactNode;
  apCount: number;
  isActivePlayer?: boolean;
};

export const PeripheralZoneRail: FC<PeripheralZoneRailProps> = ({
  owner,
  deck,
  sideline,
  removal,
}) => {
  const zones = { deck, sideline, removal };
  const order: PublicZoneKind[] =
    owner === 'player' ? ['deck', 'sideline', 'removal'] : ['removal', 'sideline', 'deck'];

  return (
    <div
      data-testid={`${owner}-peripheral-zone-rail`}
      data-rail-kind="public"
      className={`${styles.publicRail} pointer-events-auto`}
    >
      <div data-testid={`${owner}-public-zone-grid`} className={styles.publicGrid}>
        {order.map((zone) => (
          <div
            key={zone}
            data-testid={`${owner}-public-zone-anchor-${zone}`}
            data-zone-kind={zone}
            className={`${styles.zoneAnchor} min-h-11 min-w-11`}
          >
            <div data-rail-visual className={`${styles.railVisual} ${styles.publicVisual}`}>
              {zones[zone]}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ResourceZoneRail: FC<ResourceZoneRailProps> = ({
  owner,
  ap,
  life,
  apCount,
  isActivePlayer = false,
}) => {
  return (
    <div
      data-testid={`${owner}-resource-zone-rail`}
      data-rail-kind="resource"
      data-owner={owner}
      data-active-player={isActivePlayer ? 'true' : 'false'}
      className={`${styles.resourceRail} pointer-events-auto`}
    >
      <div data-testid={`${owner}-resource-zone-grid`} className={styles.resourceGrid}>
        <div
          data-testid={`${owner}-ap-zone-anchor`}
          data-zone-kind="ap"
          data-active-ap-anchor={isActivePlayer ? 'true' : 'false'}
          aria-hidden={!isActivePlayer}
          className={`${styles.zoneAnchor} min-h-11 min-w-11`}
        >
          <div data-rail-visual className={`${styles.railVisual} ${styles.resourceVisual}`}>
            {ap}
          </div>
          {owner === 'player' && (
            <span
              data-testid="player-ap-count"
              aria-label={`AP count ${apCount}`}
              className="absolute right-0 top-0 z-30 flex min-h-6 min-w-6 items-center justify-center rounded-full border border-yellow-300/60 bg-slate-950/90 px-1 text-xs font-black text-yellow-300 shadow-lg"
            >
              {apCount}
            </span>
          )}
        </div>
        <div
          data-testid={`${owner}-life-zone-anchor`}
          data-zone-kind="life"
          className={`${styles.zoneAnchor} min-h-11 min-w-11`}
        >
          <div data-rail-visual className={`${styles.railVisual} ${styles.resourceVisual}`}>
            {life}
          </div>
        </div>
      </div>
    </div>
  );
};
