/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MainFieldContainer } from './MainFieldContainer';

describe('MainFieldContainer field allocation', () => {
  it('keeps the idle table-flip surface out of the board transform tree', () => {
    render(
      <MainFieldContainer tableFlipToken={0}>
        <div>Opponent</div>
        <div>Commands</div>
        <div>Player</div>
      </MainFieldContainer>,
    );

    const surface = screen.getByTestId('table-flip-surface');

    expect(surface).not.toHaveAttribute('data-table-flipping');
    expect(surface).not.toHaveAttribute('style');
  });

  it('renders children in normal flow without a measured or portaled board plane', () => {
    const resizeObserver = vi.fn();
    const originalResizeObserver = globalThis.ResizeObserver;
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: resizeObserver,
    });

    try {
      render(
        <MainFieldContainer>
          <div data-testid="opponent-playmat">Opponent</div>
          <div data-testid="command-seam">Commands</div>
          <div data-testid="player-playmat">Player</div>
        </MainFieldContainer>,
      );

      const viewport = screen.getByTestId('board-field-viewport');
      const layout = screen.getByTestId('board-field-layout');

      expect(viewport).toContainElement(layout);
      expect(layout).toContainElement(screen.getByTestId('opponent-playmat'));
      expect(layout).toContainElement(screen.getByTestId('command-seam'));
      expect(layout).toContainElement(screen.getByTestId('player-playmat'));
      expect(layout).not.toHaveStyle({ transform: expect.any(String) });
      expect(screen.queryByTestId('board-field-plane')).not.toBeInTheDocument();
      expect(screen.queryByTestId('board-edge-rails')).not.toBeInTheDocument();
      expect(resizeObserver).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'ResizeObserver', {
        configurable: true,
        writable: true,
        value: originalResizeObserver,
      });
    }
  });

  it('keeps the playmat inside a triggerable table-flip surface', () => {
    const view = render(
      <MainFieldContainer tableFlipToken={0}>
        <div>Opponent</div>
        <div>Commands</div>
        <div>Player</div>
      </MainFieldContainer>,
    );

    view.rerender(
      <MainFieldContainer tableFlipToken={1}>
        <div>Opponent</div>
        <div>Commands</div>
        <div>Player</div>
      </MainFieldContainer>,
    );

    expect(screen.getByTestId('table-flip-surface')).toContainElement(
      screen.getByTestId('board-field-layout'),
    );
    expect(screen.getByTestId('table-flip-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('table-flip-overlay')).toHaveTextContent("┻━┻ ︵ヽ(`Д´)ﾉ︵ ┻━┻");
  });

  it('retains the same surface and uncontrolled input across a flip', () => {
    const field = (token: number) => (
      <MainFieldContainer tableFlipToken={token}><input aria-label="Choice" defaultValue="initial" /></MainFieldContainer>
    );
    const view = render(field(0));
    const surface = screen.getByTestId('table-flip-surface');
    const input = screen.getByRole('textbox', { name: 'Choice' });
    fireEvent.change(input, { target: { value: 'selected' } });
    view.rerender(field(1));
    expect(screen.getByTestId('table-flip-surface')).toBe(surface);
    expect(screen.getByRole('textbox', { name: 'Choice' })).toBe(input);
    fireEvent.animationEnd(surface);
    expect(surface).not.toHaveAttribute('data-table-flipping');
    expect(surface.style.transform).toBe('');
    expect(surface.style.getPropertyValue('--table-flip-duration')).toBe('');
    expect(input).toHaveValue('selected');
  });

  it('assigns deterministic flight vectors to cards during the flip', () => {
    const view = render(
      <MainFieldContainer tableFlipToken={0}>
        <div data-card-id="front-line-card" />
        <div data-ap-card-item="ap-card" />
      </MainFieldContainer>,
    );

    view.rerender(
      <MainFieldContainer tableFlipToken={1}>
        <div data-card-id="front-line-card" />
        <div data-ap-card-item="ap-card" />
      </MainFieldContainer>,
    );

    const surface = screen.getByTestId('table-flip-surface');
    expect(surface).toHaveAttribute('data-table-flipping', 'true');
    const fieldCard = surface.querySelector<HTMLElement>('[data-card-id]');
    const apCard = surface.querySelector<HTMLElement>('[data-ap-card-item]');
    expect(fieldCard?.style.getPropertyValue('--table-flip-x')).toMatch(/^-?\d+vw$/);
    expect(apCard?.style.getPropertyValue('--table-flip-rotation')).toMatch(/^-?\d+deg$/);
  });
});
