// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActionButton } from './ActionButton';

describe('ActionButton', () => {
  it('does not submit an enclosing form by default', () => {
    render(<ActionButton>Open</ActionButton>);

    expect(screen.getByRole('button', { name: 'Open' }).getAttribute('type')).toBe('button');
  });

  it('preserves an explicit submit type', () => {
    render(<ActionButton type="submit">Save</ActionButton>);

    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('type')).toBe('submit');
  });
});
