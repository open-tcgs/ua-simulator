import { describe, it, expect } from 'vitest';
import { isResolutionResult, isCombatResolutionResult } from './types';

describe('ResolutionResult type guards', () => {
  describe('isResolutionResult', () => {
    it('returns true for a valid COMPLETE result', () => {
      const val = { status: 'COMPLETE', playerId: '0' };
      expect(isResolutionResult(val)).toBe(true);
    });

    it('returns true for a valid WAITING_FOR_INPUT result', () => {
      const val = { status: 'WAITING_FOR_INPUT', playerId: '1', stage: 'combat' };
      expect(isResolutionResult(val)).toBe(true);
    });

    it('returns true for a valid INVALID result', () => {
      const val = { status: 'INVALID', playerId: '0' };
      expect(isResolutionResult(val)).toBe(true);
    });

    it('returns false for null or undefined', () => {
      expect(isResolutionResult(null)).toBe(false);
      expect(isResolutionResult(undefined)).toBe(false);
    });

    it('returns false for missing status', () => {
      const val = { playerId: '0' };
      expect(isResolutionResult(val)).toBe(false);
    });

    it('returns false for missing playerId', () => {
      const val = { status: 'COMPLETE' };
      expect(isResolutionResult(val)).toBe(false);
    });

    it('returns false for invalid status value', () => {
      const val = { status: 'HELLO', playerId: '0' };
      expect(isResolutionResult(val)).toBe(false);
    });
  });

  describe('isCombatResolutionResult', () => {
    it('returns true for a valid ResolutionResult (structural compatibility)', () => {
      const val = { status: 'COMPLETE', playerId: '0' };
      expect(isCombatResolutionResult(val)).toBe(true);
    });

    it('returns true for a result with combat-specific fields', () => {
      const val = {
        status: 'COMPLETE',
        playerId: '0',
        battleResult: 'win',
        impactDamageDealt: true,
      };
      expect(isCombatResolutionResult(val)).toBe(true);
    });
  });
});
