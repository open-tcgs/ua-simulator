// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppDialog } from './AppDialog';

describe('AppDialog', () => {
  it('provides accessible naming and dismisses with Escape', () => {
    const onClose = vi.fn();
    render(
      <AppDialog open onClose={onClose} title="Choose a deck" description="Pick one to play.">
        <button type="button">First choice</button>
      </AppDialog>,
    );

    expect(screen.getByRole('dialog', { name: 'Choose a deck' })).toBeInTheDocument();
    expect(screen.getByText('Pick one to play.')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders a safe close control and optional footer', () => {
    const onClose = vi.fn();
    render(
      <AppDialog
        open
        onClose={onClose}
        title="Confirm"
        footer={<button type="button">Continue</button>}
      >
        Content
      </AppDialog>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });
});
