// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { createPortal } from 'react-dom';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardSurface } from './BoardSurface';
import { useResolutionOverlayOutlet } from './ResolutionPortalContext';
import { ReplayBoardLayout } from './replay/ReplayBoardLayout';

function ResolutionFixture() {
  const outlet = useResolutionOverlayOutlet();
  return outlet ? createPortal(<div data-testid="resolution-overlay-surface">Choose a card</div>, outlet) : null;
}

describe('standalone board surface', () => {
  it('keeps field allocation and portals while using host-supplied views', () => {
    const { container } = render(
      <BoardSurface
        opponentHandLength={6}
        opponentHand={<div data-testid="opponent-hand">Face-down backs only</div>}
        hand={<button>My hand</button>}
        commandDock={<button>Dock command</button>}
        commandBar={<button>Bar command</button>}
        hasInlineHandPrompt
      >
        <div>Opponent line</div>
        <div>Player line</div>
        <ResolutionFixture />
      </BoardSurface>,
    );
    expect(screen.getByTestId('board-shell')).toHaveAttribute('data-inline-hand-prompt', 'true');
    const layout = within(screen.getByTestId('board-field-layout'));
    expect(layout.getByText('Opponent line')).toBeInTheDocument();
    expect(layout.getByText('Player line')).toBeInTheDocument();
    expect(screen.getByTestId('opponent-hand-count')).toHaveTextContent('6');
    expect(screen.getByTestId('command-dock-layer')).toHaveTextContent('Dock command');
    expect(screen.getByTestId('command-bar-layer')).toHaveTextContent('Bar command');
    const hand = screen.getByRole('button', { name: 'My hand' });
    expect(screen.getByTestId('board-hand-portal')).toContainElement(hand);
    expect(hand.parentElement).toHaveClass('pointer-events-auto');
    expect(container).not.toContainElement(hand);
    expect(screen.getByTestId('resolution-overlay-root')).toHaveTextContent('Choose a card');
  });

  it('supports replay without using the live command or hand portals', () => {
    render(
      <ReplayBoardLayout header={<button>Pause replay</button>} opponentHand={<div>Replay backs</div>} hand={<div>Replay hand</div>}>
        <div>Replay field</div>
      </ReplayBoardLayout>,
    );
    expect(screen.getByRole('group', { name: 'Match controls' })).toHaveTextContent('Pause replay');
    expect(screen.getByTestId('board-field-layout')).toHaveTextContent('Replay field');
    expect(screen.getByTestId('board-hand-row')).toHaveTextContent('Replay hand');
    expect(screen.queryByTestId('board-hand-portal')).not.toBeInTheDocument();
  });
});
