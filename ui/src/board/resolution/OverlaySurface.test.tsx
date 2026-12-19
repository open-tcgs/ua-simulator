/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OverlaySurface } from './OverlaySurface';
import { BoardSurface } from '../BoardSurface';
import {
  ResolutionPortalProvider,
  useResolutionOverlayOutletRegistration,
} from '../ResolutionPortalContext';

function TestResolutionOutlet() {
  const registerOutlet = useResolutionOverlayOutletRegistration();
  return <div ref={registerOutlet} data-testid="test-resolution-outlet" />;
}

describe('OverlaySurface', () => {
  it('uses a full-height slotted frame with the body as its only scroll region', () => {
    render(
      <OverlaySurface>
        <div>Resolution content</div>
      </OverlaySurface>,
    );

    const overlay = screen.getByTestId('resolution-overlay-surface');
    expect(overlay).toHaveClass(
      'fixed',
      'inset-0',
      'overflow-hidden',
      'bg-slate-950/75',
      'backdrop-blur-[1px]',
    );
    expect(overlay.style.bottom).toBe('');
    expect(overlay).toHaveStyle({ zIndex: '400' });
    expect(screen.getByTestId('resolution-body')).toHaveClass(
      'min-h-0',
      'overflow-y-auto',
      'overscroll-contain',
    );
    expect(screen.getByTestId('resolution-action-outlet')).toHaveClass(
      'border-t',
      'border-white/10',
    );
    expect(screen.getByText('Resolution content')).toBeInTheDocument();
  });

  it('keeps explicit header content outside the scrolling body', () => {
    render(
      <OverlaySurface header={<div>Ability description</div>}>
        <div>Decision cards</div>
      </OverlaySurface>,
    );

    expect(screen.getByTestId('resolution-header')).toHaveTextContent('Ability description');
    expect(screen.getByTestId('resolution-body')).not.toContainElement(
      screen.getByText('Ability description'),
    );
  });

  it('lets an expandable header share the body scroll area while keeping actions outside it', () => {
    render(
      <OverlaySurface header={<div>Ability description</div>} scrollHeader>
        <div>Decision cards</div>
      </OverlaySurface>,
    );

    const body = screen.getByTestId('resolution-body');
    expect(body).toContainElement(screen.getByTestId('resolution-header'));
    expect(body).toContainElement(screen.getByText('Decision cards'));
    expect(body).not.toContainElement(screen.getByTestId('resolution-action-outlet'));
  });

  it('portals into the host supplied by the board shell contract', () => {
    render(
      <ResolutionPortalProvider>
        <TestResolutionOutlet />
        <OverlaySurface>
          <div>Portalled resolution</div>
        </OverlaySurface>
      </ResolutionPortalProvider>,
    );

    expect(screen.getByTestId('test-resolution-outlet')).toContainElement(
      screen.getByTestId('resolution-overlay-surface'),
    );
    expect(screen.getByText('Portalled resolution')).toBeInTheDocument();
  });

  it('contains focus in the modal and its hand, then restores focus on minimize', () => {
    const board = (isMinimized: boolean) => (
      <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand choice</button>}>
        <button>Open resolution</button>
        <OverlaySurface isMinimized={isMinimized} header={<span>Select card</span>}>
          <button>Confirm</button>
        </OverlaySurface>
      </BoardSurface>
    );
    const view = render(board(true));
    const trigger = screen.getByRole('button', { name: 'Open resolution' });
    trigger.focus();
    view.rerender(board(false));
    const dialog = screen.getByRole('dialog', { name: 'Select card' });
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    const hand = screen.getByRole('button', { name: 'Hand choice' });
    expect(dialog).toContainElement(hand);
    expect(confirm).toHaveFocus();
    expect(trigger.closest('[inert]')).toBeTruthy();
    fireEvent.keyDown(confirm, { key: 'Tab' });
    expect(hand).toHaveFocus();
    fireEvent.keyDown(hand, { key: 'Tab' });
    expect(confirm).toHaveFocus();
    trigger.focus();
    expect(confirm).toHaveFocus();
    view.rerender(board(true));
    expect(trigger).toHaveFocus();
    expect(trigger.closest('[inert]')).toBeNull();
  });

  it('does not render while minimized', () => {
    render(
      <OverlaySurface isMinimized>
        <div>Hidden resolution</div>
      </OverlaySurface>,
    );

    expect(screen.queryByTestId('resolution-overlay-surface')).not.toBeInTheDocument();
  });
});
