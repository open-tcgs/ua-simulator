import { describe, expect, it } from 'vitest';
import { canViewerSeeCardUnderFace } from './canViewerSeeCardUnderFace';

describe('canViewerSeeCardUnderFace', () => {
  const ownerPlayerId = '0';
  const opponentPlayerId = '1';

  it.each(['public', 'private', 'hidden'] as const)(
    'lets the owner see a %s card under',
    (visibility) => {
      expect(canViewerSeeCardUnderFace({ visibility }, ownerPlayerId, ownerPlayerId)).toBe(true);
    },
  );

  it.each([
    ['public', true],
    ['private', false],
    ['hidden', false],
  ] as const)(
    'shows a %s card under to an opponent only when it is public',
    (visibility, expected) => {
      expect(canViewerSeeCardUnderFace({ visibility }, ownerPlayerId, opponentPlayerId)).toBe(
        expected,
      );
    },
  );

  it.each([
    ['public', true],
    ['private', false],
    ['hidden', false],
  ] as const)(
    'treats an absent viewer as a non-owner for a %s card under',
    (visibility, expected) => {
      expect(canViewerSeeCardUnderFace({ visibility }, ownerPlayerId, undefined)).toBe(expected);
    },
  );
});
