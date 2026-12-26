// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OpponentHandView } from './hand/OpponentHandView';
import { PeripheralZoneRail, ResourceZoneRail } from './PeripheralZoneRail';
import { PlaymatView, TacticalRow } from './PlaymatView';

describe('registry-free board views', () => {
  it('renders the original opponent rail order and the active resource marker', () => {
    render(
      <PlaymatView
        owner="opponent"
        isActivePlayer
        resourceRail={<ResourceZoneRail owner="opponent" apCount={3} isActivePlayer ap="AP" life="Life" />}
        peripheralRail={<PeripheralZoneRail owner="opponent" deck="Deck" sideline="Sideline" removal="Removal" />}
      >
        <TacticalRow>Energy</TacticalRow>
        <TacticalRow>Front</TacticalRow>
      </PlaymatView>,
    );
    const field = within(screen.getByTestId('opponent-playmat'));
    expect(field.getByTestId('opponent-ap-zone-anchor')).toHaveAttribute('data-active-ap-anchor', 'true');
    expect(field.getByTestId('opponent-tactical-core').textContent).toBe('EnergyFront');
    expect(field.getByTestId('opponent-public-zone-grid').textContent).toBe('RemovalSidelineDeck');
  });

  it('keeps an inactive AP zone accessible', () => {
    render(<ResourceZoneRail owner="player" apCount={2} ap={<button>Unused AP</button>} life="Life" />);
    const anchor = screen.getByTestId('player-ap-zone-anchor');
    expect(anchor).toHaveAttribute('data-active-ap-anchor', 'false');
    expect(screen.getByRole('button', { name: 'Unused AP' })).toBeInTheDocument();
  });

  it('draws and anchors anonymous backs from a count; recent draws need no card identity', () => {
    const registerSlot = vi.fn();
    const intakeRef = vi.fn();
    const { rerender } = render(<OpponentHandView handLength={2} registerSlot={registerSlot} intakeRef={intakeRef} />);
    expect(intakeRef).toHaveBeenCalledWith(screen.getByTestId('opponent-hand-intake'));
    expect(registerSlot).toHaveBeenCalledWith(1, expect.any(HTMLElement));
    expect(screen.getByTestId('opponent-hand').querySelectorAll('[data-opponent-hand-card-index]')).toHaveLength(2);

    rerender(<OpponentHandView handLength={3} registerSlot={registerSlot} intakeRef={intakeRef} />);
    expect(screen.getByTestId('opponent-hand-recent-gain')).toHaveTextContent('+1');
    expect(registerSlot).toHaveBeenCalledWith(2, expect.any(HTMLElement));
    expect(screen.getByTestId('opponent-hand').querySelectorAll('[data-card-id]')).toHaveLength(0);
  });
});
