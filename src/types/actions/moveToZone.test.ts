import { describe, expect, it } from 'vitest';
import { MoveToZoneActionSchema } from './moveToZone';

describe('MoveToZoneActionSchema', () => {
  it.each([
    { sourceZone: 'under', playState: 'resting' },
    { destinationCardId: 'host' },
    { moveLocation: 'bottom' },
    { faceUpOnTop: true },
    { destinationZone: 'none' },
  ])('rejects unsupported movement options %j', (options) => {
    expect(
      MoveToZoneActionSchema.safeParse({
        type: 'moveToZone',
        target: 'self',
        destinationZone: 'frontLine',
        ...options,
      }).success,
    ).toBe(false);
  });

  it('accepts action-level optional selection bounds', () => {
    expect(
      MoveToZoneActionSchema.safeParse({
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'hand',
        minSelection: 0,
        maxSelection: 1,
      }).success,
    ).toBe(true);
  });

  it('accepts conditional target restrictions consumed by target resolution', () => {
    expect(
      MoveToZoneActionSchema.safeParse({
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'hand',
        conditionalRestrictions: [{ restrictions: { color: ['green'] } }],
      }).success,
    ).toBe(true);
  });

  it.each([
    { destinationZone: 'frontLine', success: true },
    { destinationZone: 'energyLine', success: true },
    { destinationZone: 'otherLine', success: true },
    { destinationZone: 'hand', success: false },
    { destinationZone: 'sidelined', success: false },
  ])(
    'accepts saveDisplacedResultAs only for a field-line destination ($destinationZone)',
    ({ destinationZone, success }) => {
      expect(
        MoveToZoneActionSchema.safeParse({
          type: 'moveToZone',
          target: 'choice',
          destinationZone,
          saveDisplacedResultAs: 'displaced',
        }).success,
      ).toBe(success);
    },
  );
});
