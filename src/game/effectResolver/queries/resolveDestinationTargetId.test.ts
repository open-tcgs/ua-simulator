import { describe, expect, it } from 'vitest';
import { resolveDestinationTargetId } from './resolveDestinationTargetId';

describe('resolveDestinationTargetId', () => {
  const savedDestination = { type: 'savedResult' as const, resultKey: 'narakuDestination' };

  it('uses the single saved result even after later selections replace lastChosen', () => {
    expect(
      resolveDestinationTargetId(
        {
          targets: ['looked-card'],
          savedActionResults: { narakuDestination: ['saved-naraku'] },
        },
        savedDestination,
        'source',
      ),
    ).toBe('saved-naraku');
  });

  it('fails closed for blank, unknown, multiple, and consumed saved destinations', () => {
    expect(resolveDestinationTargetId(undefined, savedDestination, 'source')).toBeUndefined();
    expect(
      resolveDestinationTargetId(
        { savedActionResults: { narakuDestination: ['first', 'second'] } },
        savedDestination,
      ),
    ).toBeUndefined();
    expect(
      resolveDestinationTargetId(
        {
          savedActionResults: { narakuDestination: ['saved-naraku'] },
          consumedSavedActionResults: { narakuDestination: ['saved-naraku'] },
        },
        savedDestination,
      ),
    ).toBeUndefined();
  });

  it('retains legacy lastChosen behavior', () => {
    expect(resolveDestinationTargetId({ targets: ['latest-choice'] }, 'lastChosen', 'source')).toBe(
      'latest-choice',
    );
  });
});
