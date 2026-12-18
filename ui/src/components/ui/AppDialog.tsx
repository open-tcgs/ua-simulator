import {
  Dialog,
  DialogBackdrop,
  DialogDescription,
  DialogPanel,
  DialogTitle,
} from '@headlessui/react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';
type DialogPresentation = 'center' | 'sheet';

export interface AppDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: DialogSize;
  presentation?: DialogPresentation;
  closeLabel?: string;
  panelClassName?: string;
}

const sizeClasses: Record<DialogSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
  full: 'max-w-[min(96rem,calc(100vw-2rem))]',
};

/** Accessible application dialog with one focus, dismissal, portal, and layout contract. */
export function AppDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  presentation = 'center',
  closeLabel = 'Close dialog',
  panelClassName = '',
}: AppDialogProps) {
  const isSheet = presentation === 'sheet';

  return (
    <Dialog open={open} onClose={onClose} className="relative z-[9999]">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-md transition-opacity duration-200 data-closed:opacity-0 motion-reduce:duration-0"
      />
      <div
        className={`fixed inset-0 flex overflow-y-auto p-3 sm:p-6 ${
          isSheet ? 'items-end sm:items-center' : 'items-center'
        } justify-center`}
      >
        <DialogPanel
          transition
          className={`relative flex max-h-[92dvh] w-full ${sizeClasses[size]} flex-col overflow-hidden border border-white/10 bg-slate-900/95 shadow-2xl backdrop-blur-xl transition duration-200 data-closed:translate-y-3 data-closed:scale-[0.98] data-closed:opacity-0 motion-reduce:duration-0 ${
            isSheet ? 'rounded-t-2xl sm:rounded-2xl' : 'rounded-2xl'
          } ${panelClassName}`}
        >
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 bg-slate-950/60 px-5 py-4">
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold text-white">{title}</DialogTitle>
              {description && (
                <DialogDescription className="mt-1 text-xs leading-5 text-slate-400">
                  {description}
                </DialogDescription>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          {footer && (
            <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-white/10 bg-slate-950/60 px-5 py-4">
              {footer}
            </footer>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
}
