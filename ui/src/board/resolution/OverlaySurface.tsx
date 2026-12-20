import { useId, useLayoutEffect, useRef, useState, ReactNode, FC, HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  ResolutionActionOutletContext,
  useResolutionOverlayOutlet,
} from '../ResolutionPortalContext';

type DialogName = { label?: string; labelledBy?: string };
type DialogOwner = DialogName & { surface: HTMLElement; wasInert: boolean };
type DialogRegistration = {
  updateName: (name: DialogName) => void;
  unregister: () => void;
};

// The board hand and every active resolution surface share one dialog frame.
const dialogRegistrations = new WeakMap<HTMLElement, (owner: DialogOwner) => DialogRegistration>();

function registerDialogOwner(dialog: HTMLElement, owner: DialogOwner): DialogRegistration {
  const existing = dialogRegistrations.get(dialog);
  if (existing) return existing(owner);

  const document = dialog.ownerDocument;
  const previousFocus = document.activeElement;
  const owners: DialogOwner[] = [];
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('tabindex', '-1');

  // Keep the overlay and its sibling hand in the same interactive boundary.
  const inertSiblings: HTMLElement[] = [];
  for (let current: HTMLElement | null = dialog; current?.parentElement; current = current.parentElement) {
    for (const sibling of current.parentElement.children) {
      if (sibling === current || !(sibling instanceof HTMLElement)) continue;
      // Headless UI may independently lock the application's body-level mount
      // container. Lock its contents so either dialog can close first.
      const targets = current.parentElement === document.body &&
        sibling.matches('div:not([tabindex]):not([contenteditable]):not([role])') &&
        sibling.children.length > 0
        ? Array.from(sibling.children)
        : [sibling];
      for (const target of targets) {
        if (target instanceof HTMLElement && !target.hasAttribute('inert')) {
          target.setAttribute('inert', '');
          inertSiblings.push(target);
        }
      }
    }
    if (current.parentElement === document.body) break;
  }

  function focusableElements() {
    return Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], area[href], button, input, select, textarea, iframe, details > summary:first-of-type, [contenteditable="true"], [tabindex]',
    ))
      .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled, input[type="hidden"]') && !element.closest('[hidden], [inert]'))
      .filter((element) => {
        for (let current: HTMLElement | null = element; current && current !== dialog; current = current.parentElement) {
          if (current !== element && current.tagName === 'DETAILS' && !current.hasAttribute('open')) {
            const summary = Array.from(current.children).find((child) => child.tagName === 'SUMMARY');
            if (!summary?.contains(element)) return false;
          }
          const style = document.defaultView?.getComputedStyle(current);
          if (style?.display === 'none' || style?.visibility === 'hidden') return false;
        }
        return true;
      })
      .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
  }

  const focusFirst = () => {
    // A host modal may open above the resolution frame in a separate portal.
    const otherModal = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
      .some((modal) => modal !== dialog && !dialog.contains(modal) && !modal.closest('[inert], [hidden], [aria-hidden="true"]'));
    if (!dialog.closest('[inert]') && !otherModal) (focusableElements()[0] ?? dialog).focus();
  };
  const onFocus = (event: FocusEvent) => {
    if (event.target instanceof Node && !dialog.contains(event.target)) focusFirst();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !dialog.contains(document.activeElement) || dialog.closest('[inert]')) return;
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

  function activateLastOwner() {
    const active = owners.at(-1)!;
    for (const entry of owners) {
      if (entry.surface !== dialog) {
        entry.surface.toggleAttribute('inert', entry.wasInert || entry !== active);
      }
    }
    dialog.removeAttribute('aria-label');
    dialog.removeAttribute('aria-labelledby');
    if (active.label) dialog.setAttribute('aria-label', active.label);
    if (active.labelledBy) dialog.setAttribute('aria-labelledby', active.labelledBy);
  }

  function addOwner(entry: DialogOwner): DialogRegistration {
    owners.push(entry);
    activateLastOwner();
    focusFirst();
    function unregister() {
      const wasActive = owners.at(-1) === entry;
      owners.splice(owners.indexOf(entry), 1);
      if (entry.surface !== dialog && !entry.wasInert) entry.surface.removeAttribute('inert');
      if (owners.length > 0) {
        activateLastOwner();
        if (wasActive) focusFirst();
        return;
      }

      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKeyDown, true);
      dialogRegistrations.delete(dialog);
      for (const sibling of inertSiblings) sibling.removeAttribute('inert');
      for (const attribute of ['role', 'aria-modal', 'tabindex', 'aria-label', 'aria-labelledby']) dialog.removeAttribute(attribute);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    }
    return {
      unregister,
      updateName(name) {
        Object.assign(entry, name);
        if (owners.at(-1) === entry) activateLastOwner();
      },
    };
  }

  dialogRegistrations.set(dialog, addOwner);
  return addOwner(owner);
}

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
  const registrationRef = useRef<DialogRegistration | null>(null);
  const nameRef = useRef<DialogName>({});
  const headerId = useId();
  const label = presentationProps?.['aria-label'] ?? (header ? undefined : 'Resolve ability');
  const labelledBy = presentationProps?.['aria-labelledby'] ?? (label ? undefined : headerId);

  useLayoutEffect(() => {
    nameRef.current = { label, labelledBy };
    registrationRef.current?.updateName(nameRef.current);
  }, [label, labelledBy]);

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (isMinimized || !surface) return;
    const dialog = surface.closest<HTMLElement>('[data-resolution-dialog-frame]') ?? surface;
    const registration = registerDialogOwner(dialog, {
      surface, ...nameRef.current, wasInert: surface.hasAttribute('inert'),
    });
    registrationRef.current = registration;
    return () => {
      registrationRef.current = null;
      registration.unregister();
    };
  }, [isMinimized, overlayOutlet]);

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
