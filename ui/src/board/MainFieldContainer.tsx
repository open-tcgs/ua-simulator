import { ReactNode, FC } from 'react';
import styles from './MainFieldContainer.module.css';
import { TableFlipLayer } from './animations/TableFlipLayer';

type MainFieldContainerProps = {
  children: ReactNode;
  commandBar?: ReactNode;
  commandDock?: ReactNode;
  tableFlipToken?: number;
};

export const MainFieldContainer: FC<MainFieldContainerProps> = ({
  children,
  commandBar,
  commandDock,
  tableFlipToken = 0,
}) => {
  return (
    <div
      data-testid="board-field-viewport"
      className={styles.viewport}
      style={{ perspective: '2000px' }}
    >
      <TableFlipLayer trigger={tableFlipToken}>
        <div data-testid="board-field-layout" className={styles.layout}>
          {children}
        </div>
        {commandDock && (
          <div data-testid="command-dock-layer" className={styles.commandDockLayer}>
            {commandDock}
          </div>
        )}
      </TableFlipLayer>
      {commandBar && (
        <div data-testid="command-bar-layer" className={styles.commandBarLayer}>
          {commandBar}
        </div>
      )}
    </div>
  );
};
