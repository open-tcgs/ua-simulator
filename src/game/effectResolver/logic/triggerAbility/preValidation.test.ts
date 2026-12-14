import { CardAbility } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import {
  createTestGameState,
  createTestCard,
  createTestField,
  createTestAbility,
} from '../../../test/factories';
import { runPreValidation } from './preValidation';
import * as queries from '../../queries';

vi.mock('../../queries');

describe('runPreValidation', () => {
  it('should pass if no validators for timing', () => {
    const G = createTestGameState();
    const card = createTestCard();
    const ability: CardAbility = createTestAbility({ id: 'a1', timing: 'onPlayed', actions: [] });

    const result = runPreValidation(G, card, ability, '0', 'onPlayed');
    expect(result.valid).toBe(true);
  });

  describe('onTrigger Raid Validation', () => {
    it('should fail and move to hand if energy insufficient', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', requiredEnergy: 6 });
      const ability: CardAbility = createTestAbility({
        id: 'a1',
        timing: 'onTrigger',
        actions: [{ type: 'raid' }],
      });

      vi.spyOn(queries, 'getPlayerField').mockReturnValue(
        createTestField({
          energyAvailable: 6,
          energyLine: [
            createTestCard({ color: 'purple', requiredEnergy: 99, energyGeneration: 6 }),
          ],
        }),
      );
      vi.spyOn(queries, 'getEffectiveRequiredEnergy').mockReturnValue(6);
      vi.spyOn(queries, 'findCardContainer').mockReturnValue(null);

      const result = runPreValidation(G, card, ability, '0', 'onTrigger');

      expect(result.valid).toBe(false);
    });

    it('should pass if energy is sufficient and targets exist', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', color: 'yellow', requiredEnergy: 4 });
      const ability: CardAbility = createTestAbility({
        id: 'a1',
        timing: 'onTrigger',
        actions: [{ type: 'raid' }],
        optional: false,
      });

      G.playerField.energyLine = [createTestCard({ color: 'yellow', energyGeneration: 6 })];
      vi.spyOn(queries, 'hasRaidTargets').mockReturnValue([createTestCard({ gameCardId: 't1' })]);

      const result = runPreValidation(G, card, ability, '0', 'onTrigger');

      expect(result.valid).toBe(true);
    });

    it('should fail if energy sufficient but no targets', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', requiredEnergy: 0 });
      const ability: CardAbility = createTestAbility({
        id: 'a1',
        timing: 'onTrigger',
        actions: [{ type: 'raid' }],
        optional: false,
      });

      vi.spyOn(queries, 'getPlayerField').mockReturnValue(createTestField({ energyAvailable: 10 }));
      vi.spyOn(queries, 'getEffectiveRequiredEnergy').mockReturnValue(0);
      vi.spyOn(queries, 'hasRaidTargets').mockReturnValue([]);
      vi.spyOn(queries, 'findCardContainer').mockReturnValue(null);

      const result = runPreValidation(G, card, ability, '0', 'onTrigger');

      expect(result.valid).toBe(false);
    });
  });
});
