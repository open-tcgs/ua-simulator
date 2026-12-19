import { useId, useLayoutEffect, useRef, useState, ReactNode, FC, HTMLAttributes } from 'react';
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

  const surfaceRef = useRef<HTMLDivElement>(null);
  const headerId = useId();
  const label = presentationProps?.['aria-label'] ?? (header ? undefined : 'Resolve ability');
  const labelledBy = presentationProps?.['aria-labelledby'] ?? (label ? undefined : headerId);

  useLayoutEffect(() => {
    if (isMinimized || !surfaceRef.current) return;
    const dialog = surfaceRef.current.closest<HTMLElement>('[data-resolution-dialog-frame]') ?? surfaceRef.current;
    const previousFocus = dialog.ownerDocument.activeElement;
    const document = dialog.ownerDocument;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('tabindex', '-1');
    if (label) dialog.setAttribute('aria-label', label);
    if (labelledBy) dialog.setAttribute('aria-labelledby', labelledBy);

    // Keep the overlay and its sibling hand in the same interactive boundary.
    const inertSiblings: HTMLElement[] = [];
    for (let current: HTMLElement | null = dialog; current?.parentElement; current = current.parentElement) {
      for (const sibling of current.parentElement.children) {
        if (sibling !== current && sibling instanceof HTMLElement && !sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          inertSiblings.push(sibling);
        }
      }
      if (current.parentElement === document.body) break;
    }

    function focusableElements() {
      return Array.from(dialog.querySelectorAll<HTMLElement>('a[href], area[href], button, input, select, textarea, iframe, [contenteditable="true"], [tabindex]'))
        .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled, input[type="hidden"]') && !element.closest('[hidden], [inert]'))
        .filter((element) => {
          for (let current: HTMLElement | null = element; current && current !== dialog; current = current.parentElement) {
            const style = document.defaultView?.getComputedStyle(current);
            if (style?.display === 'none' || style?.visibility === 'hidden') return false;
          }
          return true;
        })
        .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
    }
    const focusFirst = () => (focusableElements()[0] ?? dialog).focus();
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) focusFirst();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const elements = focusableElements();
      const index = elements.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? (index <= 0 ? elements.at(-1) : elements[index - 1])
        : (elements[index + 1] ?? elements[0]);
      event.preventDefault();
      (next ?? dialog).focus();
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKeyDown, true);
    focusFirst();
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKeyDown, true);
      for (const sibling of inertSiblings) sibling.removeAttribute('inert');
      for (const attribute of ['role', 'aria-modal', 'tabindex', 'aria-label', 'aria-labelledby']) dialog.removeAttribute(attribute);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [isMinimized, overlayOutlet, label, labelledBy]);

  if (isMinimized) return null;

  const headerContent = header && (
    <header id={headerId} data-testid="resolution-header" className="shrink-0">
      {header}
    </header>
  );
  const surface = (
    <ResolutionActionOutletContext.Provider value={actionOutlet}>
      <div
        {...presentationProps}
        role={undefined}
        aria-modal={undefined}
        aria-label={undefined}
        aria-labelledby={undefined}
        tabIndex={undefined}
        ref={surfaceRef}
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
