/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OverlaySurface } from './OverlaySurface';
import { BoardSurface } from '../BoardSurface';
import { AppDialog } from '../../components/ui/AppDialog';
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

  it('cycles through a native summary and skips collapsed details content', () => {
    render(
      <OverlaySurface header={
        <details>
          <summary>Ability details</summary>
          <button>Details action</button>
        </details>
      }>
        <button>Confirm</button>
      </OverlaySurface>,
    );

    const summary = screen.getByText('Ability details');
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(summary).toHaveFocus();
    fireEvent.keyDown(summary, { key: 'Tab' });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(confirm, { key: 'Tab', shiftKey: true });
    expect(summary).toHaveFocus();

    const details = summary.closest('details')!;
    details.open = true;
    fireEvent.keyDown(summary, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Details action' })).toHaveFocus();
  });

  it('leaves keyboard navigation to an overlapping host dialog', async () => {
    const board = (open: boolean) => (
      <>
        <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand</button>}>
          <OverlaySurface header={<span>Resolution</span>}>
            <button>Resolution choice</button>
          </OverlaySurface>
        </BoardSurface>
        <AppDialog open={open} onClose={() => undefined} title="Host dialog">
          <button>First host choice</button>
          <button>Second host choice</button>
        </AppDialog>
      </>
    );
    const view = render(board(false));
    expect(screen.getByRole('button', { name: 'Resolution choice' })).toHaveFocus();

    view.rerender(board(true));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Host dialog' })).toBeInTheDocument());
    const hostChoice = screen.getByRole('button', { name: 'First host choice' });
    hostChoice.focus();
    expect(hostChoice).toHaveFocus();
    expect(fireEvent.keyDown(hostChoice, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(hostChoice, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(hostChoice).toHaveFocus();

    view.rerender(board(false));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Host dialog' })).not.toBeInTheDocument());
    const resolutionChoice = screen.getByRole('button', { name: 'Resolution choice' });
    resolutionChoice.focus();
    fireEvent.keyDown(resolutionChoice, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Hand' })).toHaveFocus();
  });

  it('keeps an already-open host dialog interactive when resolution opens', async () => {
    const board = (resolutionOpen: boolean, hostOpen: boolean) => (
      <>
        <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand</button>}>
          <button>Board action</button>
          <OverlaySurface isMinimized={!resolutionOpen} header="Resolution">
            <button>Resolution choice</button>
          </OverlaySurface>
        </BoardSurface>
        <AppDialog open={hostOpen} onClose={() => undefined} title="Host dialog">
          <button>Host choice</button>
        </AppDialog>
      </>
    );
    const view = render(board(false, true));
    const hostChoice = await screen.findByRole('button', { name: 'Host choice' });
    hostChoice.focus();
    view.rerender(board(true, true));
    expect(hostChoice.closest('[inert]')).toBeNull();
    expect(hostChoice).toHaveFocus();
    expect(fireEvent.keyDown(hostChoice, { key: 'Tab' })).toBe(true);

    view.rerender(board(true, false));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Host dialog' })).not.toBeInTheDocument());
    const resolutionChoice = screen.getByRole('button', { name: 'Resolution choice' });
    await waitFor(() => expect(resolutionChoice).toHaveFocus());
    fireEvent.keyDown(resolutionChoice, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Hand' })).toHaveFocus();
    expect(screen.getByText('Board action').closest('[inert]')).toBeTruthy();

    view.rerender(board(false, false));
    expect(screen.getByText('Board action').closest('[inert]')).toBeNull();
  });

  it('locks newly mounted and replaced app-root children until resolution closes', async () => {
    const board = (open: boolean, background: string | null) => (
      <>
        <BoardSurface opponentHandLength={0} opponentHand={null} hand={null}>
          <OverlaySurface isMinimized={!open}><button>Confirm</button></OverlaySurface>
        </BoardSurface>
        {background && <button key={background}>{background}</button>}
      </>
    );
    const view = render(board(true, null));
    view.rerender(board(true, 'New background'));
    const first = screen.getByText('New background');
    await waitFor(() => expect(first).toHaveAttribute('inert'));
    view.rerender(board(true, 'Replacement background'));
    const replacement = screen.getByText('Replacement background');
    await waitFor(() => expect(replacement).toHaveAttribute('inert'));
    expect(first).not.toHaveAttribute('inert');
    view.rerender(board(false, 'Replacement background'));
    expect(replacement).not.toHaveAttribute('inert');
  });

  it('updates an older surface name without stealing ownership or focus', () => {
    const board = (firstName: string, secondName: string, secondOpen = true) => (
      <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand</button>}>
        <OverlaySurface presentationProps={{ 'aria-label': firstName }}>
          <button>First choice</button>
        </OverlaySurface>
        {secondOpen && (
          <OverlaySurface presentationProps={{ 'aria-label': secondName }}>
            <button>Second choice</button>
            <button>Another choice</button>
          </OverlaySurface>
        )}
      </BoardSurface>
    );
    const view = render(board('First prompt', 'Second prompt'));
    const choice = screen.getByRole('button', { name: 'Another choice' });
    choice.focus();
    view.rerender(board('Updated first', 'Second prompt'));
    expect(screen.getByRole('dialog', { name: 'Second prompt' })).toContainElement(choice);
    expect(choice).toHaveFocus();
    expect(screen.getByText('First choice').closest('[inert]')).toBeTruthy();

    view.rerender(board('Updated first', 'Updated second'));
    expect(screen.getByRole('dialog', { name: 'Updated second' })).toContainElement(choice);
    expect(choice).toHaveFocus();

    view.rerender(board('Updated first', 'Updated second', false));
    expect(screen.getByRole('dialog', { name: 'Updated first' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'First choice' })).toHaveFocus();
  });

  it('restores the board when resolution closes before an overlapping host dialog', async () => {
    const board = (resolutionOpen: boolean, hostOpen: boolean) => (
      <>
        <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand</button>}>
          <button>Board action</button>
          <OverlaySurface isMinimized={!resolutionOpen} header="Resolution">
            <button>Resolution choice</button>
          </OverlaySurface>
        </BoardSurface>
        <AppDialog open={hostOpen} onClose={() => undefined} title="Host dialog">
          <button>Host choice</button>
        </AppDialog>
      </>
    );
    const view = render(board(true, false));
    // jsdom does not reflect the native inert property onto the DOM attribute.
    Object.defineProperty(view.container, 'inert', {
      configurable: true,
      get() { return this.hasAttribute('inert'); },
      set(value: boolean) { this.toggleAttribute('inert', value); },
    });
    const action = screen.getByText('Board action');
    expect(action.closest('[inert]')).toBeTruthy();
    view.rerender(board(true, true));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Host dialog' })).toBeInTheDocument());

    view.rerender(board(false, true));
    expect(view.container).toHaveAttribute('aria-hidden', 'true');
    expect(view.container).toHaveAttribute('inert');
    // Headless UI owns the app root; the resolution lock must be gone.
    expect(screen.getByTestId('board-shell')).not.toHaveAttribute('inert');
    view.rerender(board(false, false));
    await waitFor(() => expect(view.container).not.toHaveAttribute('aria-hidden'));
    expect(action.closest('[inert]')).toBeNull();
    expect(view.container.inert).toBeFalsy();
    action.focus();
    expect(action).toHaveFocus();
  });

  it.each(['first', 'second'] as const)('keeps the %s surface modal when the other unmounts', (survivor) => {
    const board = (first: boolean, second: boolean) => (
      <BoardSurface opponentHandLength={0} opponentHand={null} hand={<button>Hand choice</button>}>
        <button>Open resolution</button>
        {first && (
          <OverlaySurface header={<span>first resolution</span>}>
            <button>first choice</button>
          </OverlaySurface>
        )}
        {second && (
          <OverlaySurface header={<span>second resolution</span>}>
            <button>second choice</button>
          </OverlaySurface>
        )}
      </BoardSurface>
    );
    const view = render(board(false, false));
    const trigger = screen.getByRole('button', { name: 'Open resolution' });
    trigger.focus();
    view.rerender(board(true, false));
    const first = screen.getByRole('button', { name: 'first choice' });
    expect(first).toHaveFocus();

    view.rerender(board(true, true));
    expect(screen.getByRole('dialog', { name: 'second resolution' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'second choice' })).toHaveFocus();
    expect(first.closest('[inert]')).toBeTruthy();

    view.rerender(board(survivor === 'first', survivor === 'second'));
    const dialog = screen.getByRole('dialog', { name: `${survivor} resolution` });
    const choice = screen.getByRole('button', { name: `${survivor} choice` });
    const hand = screen.getByRole('button', { name: 'Hand choice' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(trigger.closest('[inert]')).toBeTruthy();
    expect(choice).toHaveFocus();
    fireEvent.keyDown(choice, { key: 'Tab' });
    expect(hand).toHaveFocus();
    fireEvent.keyDown(hand, { key: 'Tab' });
    expect(choice).toHaveFocus();

    view.rerender(board(false, false));
    expect(trigger.closest('[inert]')).toBeNull();
    expect(trigger).toHaveFocus();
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
