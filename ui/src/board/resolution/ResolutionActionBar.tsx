import { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useResolutionActionOutlet } from '../ResolutionPortalContext';

interface ResolutionActionBarProps {
  children: ReactNode;
  className?: string;
}

/**
 * Resolution state and controls have one home: the frame footer. Keeping the
 * portal decision here lets resolution families own their local state without
 * each family knowing anything about responsive layout.
 */
export function ResolutionActionBar({ children, className = '' }: ResolutionActionBarProps) {
  const outlet = useResolutionActionOutlet();

  const actionBar = (
    <div data-testid="resolution-action-bar" className={`mx-auto w-full max-w-6xl ${className}`}>
      {children}
    </div>
  );

  return outlet ? createPortal(actionBar, outlet) : actionBar;
}
