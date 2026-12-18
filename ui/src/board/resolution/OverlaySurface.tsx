import { useState, ReactNode, FC, HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  ResolutionActionOutletContext,
  useResolutionOverlayOutlet,
} from '../ResolutionPortalContext';

interface OverlaySurfaceProps {
  header?: ReactNode;
  scrollHeader?: boolean;
  children: ReactNode;
  isMinimized?: boolean;
  className?: string;
  zIndex?: number;
  presentationProps?: HTMLAttributes<HTMLDivElement>;
}

/**
 * The layout boundary for modal resolution UI. BoardShell supplies a stable
 * host beside the existing hand portal; the inline fallback keeps isolated
 * stories and tests useful without mounting the whole board.
 */
export const OverlaySurface: FC<OverlaySurfaceProps> = ({
  header,
  scrollHeader = false,
  children,
  isMinimized = false,
  className = '',
  zIndex = 400,
  presentationProps,
}) => {
  const overlayOutlet = useResolutionOverlayOutlet();
  const [actionOutlet, setActionOutlet] = useState<HTMLElement | null>(null);

  if (isMinimized) return null;

  const headerContent = header && (
    <header data-testid="resolution-header" className="shrink-0">
      {header}
    </header>
  );
  const surface = (
    <ResolutionActionOutletContext.Provider value={actionOutlet}>
      <div
        {...presentationProps}
        data-testid="resolution-overlay-surface"
        style={{ zIndex, ...presentationProps?.style }}
        className={`${
          overlayOutlet
            ? 'relative h-full w-full'
            : 'fixed inset-0 p-[max(env(safe-area-inset-top),0.75rem)]'
        } pointer-events-auto min-h-0 overflow-hidden overscroll-none bg-slate-950/75 backdrop-blur-[1px] ${className}`}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: -8 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="grid h-full min-h-0 w-full grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
        >
          {!scrollHeader && headerContent}

          <main
            data-testid="resolution-body"
            className="row-start-2 flex min-h-0 flex-col overflow-y-auto overscroll-contain touch-pan-y"
          >
            {scrollHeader && headerContent}
            <div className="mx-auto flex w-full flex-1 flex-col items-center gap-3 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4 lg:px-8 lg:py-5">
              {children}
            </div>
          </main>

          <footer
            ref={setActionOutlet}
            data-testid="resolution-action-outlet"
            className="row-start-3 empty:hidden border-t border-white/10 bg-slate-950/95 px-3 py-2 sm:px-5 sm:py-3 lg:px-8"
          />
        </motion.div>
      </div>
    </ResolutionActionOutletContext.Provider>
  );

  return overlayOutlet ? createPortal(surface, overlayOutlet) : surface;
};
