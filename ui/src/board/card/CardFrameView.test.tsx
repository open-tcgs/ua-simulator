// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardFrameView } from './CardFrameView';
import { useCardFacePresentation } from './useCardFacePresentation';
import type { CardFramePresentation } from './cardFramePresentation';

describe('card frame presentation', () => {
  it('never evaluates the face, stack or public proxy identity for a face-down card', () => {
    const renderFront = vi.fn(() => <p>Not public</p>);
    const renderStack = vi.fn(() => <p>Underlying title</p>);
    render(
      <CardFrameView
        mode="drag"
        tabletopStack
        displayableCardsUnderCount={2}
        presentation={{ face: 'back', sleeveUrl: 'sleeve-preview' }}
        renderFront={renderFront}
        renderStack={renderStack}
        renderBack={sleeve => <span>{sleeve}</span>}
      />,
    );
    expect(screen.getByText('sleeve-preview')).toBeInTheDocument();
    expect(renderFront).not.toHaveBeenCalled();
    expect(renderStack).not.toHaveBeenCalled();
    expect(document.querySelector('[data-card-id]')).toBeNull();
  });

  it('drops former public content immediately when a rendered front becomes hidden', () => {
    const renderFront = vi.fn(() => <p>Former public face</p>);
    const renderStack = vi.fn(() => <p>Former stack</p>);
    const renderBack = () => <p>Anonymous back</p>;
    const view = render(
      <CardFrameView
        tabletopStack
        presentation={{ face: 'front', publicProxyId: 'public-token' }}
        renderFront={renderFront}
        renderBack={renderBack}
        renderStack={renderStack}
      />,
    );
    expect(screen.getByText('Former public face')).toBeInTheDocument();
    expect(screen.getByText('Former stack')).toBeInTheDocument();
    view.rerender(
      <CardFrameView
        tabletopStack
        presentation={{ face: 'back' }}
        renderFront={renderFront}
        renderBack={renderBack}
        renderStack={renderStack}
      />,
    );
    expect(screen.queryByText('Former public face')).not.toBeInTheDocument();
    expect(screen.queryByText('Former stack')).not.toBeInTheDocument();
    expect(screen.getByText('Anonymous back')).toBeInTheDocument();
  });

  it('uses the latest sleeve metadata when revealing, including a cleared sleeve', () => {
    const initial: CardFramePresentation = { face: 'back', sleeveUrl: 'first' };
    const { result, rerender } = renderHook<ReturnType<typeof useCardFacePresentation>, CardFramePresentation>((presentation) => useCardFacePresentation(presentation, false), { initialProps: initial });
    rerender({ face: 'back', sleeveUrl: 'second' });
    rerender({ face: 'front' });
    expect(result.current.backSleeveUrl).toBe('second');
    rerender({ face: 'back', sleeveUrl: 'third' });
    rerender({ face: 'back' });
    rerender({ face: 'front' });
    expect(result.current.backSleeveUrl).toBeUndefined();
  });

  it('exposes interaction hooks for an ordinary view but not an inert flight proxy', () => {
    const onContextMenu = vi.fn();
    const props = {
      presentation: { face: 'front', publicProxyId: 'public-token' } as const,
      renderFront: () => <p>Public face</p>,
      renderBack: () => null,
      onContextMenu,
    };
    const { container, rerender } = render(<CardFrameView {...props} />);
    fireEvent.contextMenu(screen.getByText('Public face'));
    expect(onContextMenu).toHaveBeenCalledOnce();
    rerender(<CardFrameView {...props} mode="flight" />);
    expect(container.querySelector('[data-card-id="public-token"]')).toBeInTheDocument();
    expect(container.querySelector('[data-card-click-surface]')).not.toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText('Public face'));
    expect(onContextMenu).toHaveBeenCalledOnce();
  });
});
