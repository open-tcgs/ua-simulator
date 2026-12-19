// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SegmentedControl } from './SegmentedControl';

it('reports the selected segment and preserves native button callbacks', () => {
  const onChange = vi.fn();
  render(
    <SegmentedControl
      value="cards"
      options={[
        { value: 'cards', label: 'Cards' },
        { value: 'stats', label: 'Stats' },
      ]}
      onChange={onChange}
    />,
  );
  expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
  const stats = screen.getByRole('button', { name: 'Stats' });
  expect(stats).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(stats);
  expect(onChange).toHaveBeenCalledWith('stats');
});

it('names icon-only options from their required title', () => {
  render(<SegmentedControl value="cards" options={[{ value: 'cards', title: 'Cards', icon: <span aria-hidden>★</span> }]} onChange={() => undefined} />);
  expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
});
