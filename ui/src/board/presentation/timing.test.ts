// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPresentationSpeed, presentationTiming, setPresentationSpeed } from './timing';

describe('presentation speed preferences', () => {
  afterEach(() => vi.restoreAllMocks());
  it('falls back when browser storage access is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(getPresentationSpeed()).toBe('standard');
    expect(presentationTiming.flip).toBe(380);
    expect(() => setPresentationSpeed('fast')).not.toThrow();
  });
});
