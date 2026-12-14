import { describe, expect, it } from 'vitest';
import {
  ReplacementProvenanceSchema,
  ResolutionDecisionTokenSchema,
  TriggerSubstitutionDecisionSchema,
} from './resolutionDecision';

describe('resolution decision schemas', () => {
  it('accepts durable decision tokens only when their revision is non-negative and integral', () => {
    expect(
      ResolutionDecisionTokenSchema.safeParse({ decisionId: 'resolution-123', revision: 0 })
        .success,
    ).toBe(true);
    expect(ResolutionDecisionTokenSchema.safeParse({ decisionId: '', revision: 0 }).success).toBe(
      false,
    );
    expect(
      ResolutionDecisionTokenSchema.safeParse({ decisionId: 'resolution-123', revision: 0.5 })
        .success,
    ).toBe(false);
  });

  it('validates rule-neutral substitution decisions and provenance', () => {
    expect(
      TriggerSubstitutionDecisionSchema.safeParse({
        family: 'triggerSubstitution',
        decisionId: 'resolution-123',
        revision: 2,
        ownerId: '0',
        orderedChoiceIds: ['original', 'replacement'],
        equivalenceGroups: [
          { equivalenceGroupId: 'original-group', choiceIds: ['original'] },
          { equivalenceGroupId: 'replacement-group', choiceIds: ['replacement'] },
        ],
      }).success,
    ).toBe(true);
    expect(
      ReplacementProvenanceSchema.safeParse({
        family: 'triggerSubstitution',
        decisionId: 'resolution-123',
        revision: 2,
        ownerId: '0',
        equivalenceGroupId: 'replacement-group',
        selectedChoiceId: 'replacement',
      }).success,
    ).toBe(true);
  });

  it('rejects renderer policy in authoritative decision state', () => {
    expect(
      TriggerSubstitutionDecisionSchema.safeParse({
        family: 'triggerSubstitution',
        decisionId: 'resolution-123',
        revision: 2,
        ownerId: '0',
        orderedChoiceIds: ['original'],
        equivalenceGroups: [{ equivalenceGroupId: 'original-group', choiceIds: ['original'] }],
        fallback: 'modal',
      }).success,
    ).toBe(false);
  });
});
