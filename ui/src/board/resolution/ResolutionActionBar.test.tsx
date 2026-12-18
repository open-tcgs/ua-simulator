/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverlaySurface } from './OverlaySurface';
import { ResolutionActionBar } from './ResolutionActionBar';

describe('ResolutionActionBar', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('docks mandatory actions in the frame footer at every viewport', () => {
    render(
      <OverlaySurface>
        <div>Scrollable resolution body</div>
        <ResolutionActionBar>
          <button type="button">Confirm</button>
        </ResolutionActionBar>
      </OverlaySurface>,
    );

    const actionBar = screen.getByTestId('resolution-action-bar');

    expect(screen.getByTestId('resolution-action-outlet')).toContainElement(actionBar);
    expect(screen.getByTestId('resolution-body')).not.toContainElement(actionBar);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });

  it('uses the same footer contract on compact screens', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );

    render(
      <OverlaySurface>
        <div>Scrollable resolution body</div>
        <ResolutionActionBar>
          <button type="button">Confirm</button>
        </ResolutionActionBar>
      </OverlaySurface>,
    );

    expect(screen.getByTestId('resolution-action-outlet')).toContainElement(
      screen.getByTestId('resolution-action-bar'),
    );
  });
});
