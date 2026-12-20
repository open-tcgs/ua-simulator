import { describe, expect, it } from 'vitest';
import { resolveDestinationTargetId } from './resolveDestinationTargetId';

describe('resolveDestinationTargetId', () => {
  const savedDestination = { type: 'savedResult' as const, resultKey: 'fixtureDBDestination' };

  it('uses the single saved result even after later selections replace lastChosen', () => {
    expect(
      resolveDestinationTargetId(
        {
          targets: ['looked-card'],
          savedActionResults: { fixtureDBDestination: ['saved-fixtureDB'] },
        },
        savedDestination,
        'source',
      ),
    ).toBe('saved-fixtureDB');
  });

  it('fails closed for blank, unknown, multiple, and consumed saved destinations', () => {
    expect(resolveDestinationTargetId(undefined, savedDestination, 'source')).toBeUndefined();
    expect(
      resolveDestinationTargetId(
        { savedActionResults: { fixtureDBDestination: ['first', 'second'] } },
        savedDestination,
      ),
    ).toBeUndefined();
    expect(
      resolveDestinationTargetId(
        {
          savedActionResults: { fixtureDBDestination: ['saved-fixtureDB'] },
          consumedSavedActionResults: { fixtureDBDestination: ['saved-fixtureDB'] },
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
