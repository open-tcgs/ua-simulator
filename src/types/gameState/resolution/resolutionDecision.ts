import { z } from 'zod';

export const ResolutionDecisionTokenSchema = z
  .object({
    decisionId: z.string().min(1),
    revision: z.number().int().nonnegative(),
  })
  .strict();

/** Durable identity for one currently interactive resolver decision. */
export type ResolutionDecisionToken = z.infer<typeof ResolutionDecisionTokenSchema>;

/**
 * A rule-level equivalence class among authoritative trigger-substitution
 * choices. The engine declares semantic equivalence; presenters independently
 * decide whether and how to collapse equivalent choices.
 */
export const TriggerSubstitutionEquivalenceGroupSchema = z
  .object({
    equivalenceGroupId: z.string().min(1),
    choiceIds: z.array(z.string().min(1)).min(1),
  })
  .strict();

export type TriggerSubstitutionEquivalenceGroup = z.infer<
  typeof TriggerSubstitutionEquivalenceGroupSchema
>;

/** Rule-neutral metadata for one authoritative trigger-substitution decision. */
export const TriggerSubstitutionDecisionSchema = ResolutionDecisionTokenSchema.extend({
  family: z.literal('triggerSubstitution'),
  ownerId: z.string().min(1),
  orderedChoiceIds: z.array(z.string().min(1)),
  equivalenceGroups: z.array(TriggerSubstitutionEquivalenceGroupSchema),
}).strict();

export type TriggerSubstitutionDecision = z.infer<typeof TriggerSubstitutionDecisionSchema>;

/** Binds follow-up resolver work to the exact substitution choice that created it. */
export const ReplacementProvenanceSchema = ResolutionDecisionTokenSchema.extend({
  family: z.literal('triggerSubstitution'),
  ownerId: z.string().min(1),
  equivalenceGroupId: z.string().min(1),
  selectedChoiceId: z.string().min(1),
}).strict();

export type ReplacementProvenance = z.infer<typeof ReplacementProvenanceSchema>;

/** Validates only resolver semantics; it contains no inline/modal policy. */
export function isStructurallyValidTriggerSubstitutionDecision(
  decision: TriggerSubstitutionDecision | undefined,
  resolverChoiceIds: readonly string[] | undefined,
  abilityChoiceIds: readonly string[] | undefined,
): decision is TriggerSubstitutionDecision {
  if (
    !decision ||
    decision.family !== 'triggerSubstitution' ||
    !resolverChoiceIds ||
    !abilityChoiceIds ||
    resolverChoiceIds.length !== decision.orderedChoiceIds.length ||
    abilityChoiceIds.length !== decision.orderedChoiceIds.length ||
    !resolverChoiceIds.every((id, index) => id === decision.orderedChoiceIds[index]) ||
    !abilityChoiceIds.every((id, index) => id === decision.orderedChoiceIds[index]) ||
    new Set(decision.orderedChoiceIds).size !== decision.orderedChoiceIds.length ||
    decision.equivalenceGroups.length === 0
  ) {
    return false;
  }

  const groupedChoiceIds: string[] = [];
  const groupIds = new Set<string>();
  const choiceOrder = new Map(
    decision.orderedChoiceIds.map((choiceId, index) => [choiceId, index]),
  );
  for (const group of decision.equivalenceGroups) {
    if (
      !group.equivalenceGroupId ||
      groupIds.has(group.equivalenceGroupId) ||
      !group.choiceIds.length ||
      new Set(group.choiceIds).size !== group.choiceIds.length ||
      !group.choiceIds.every((choiceId) => choiceOrder.has(choiceId)) ||
      !group.choiceIds.every(
        (choiceId, index) =>
          index === 0 || choiceOrder.get(group.choiceIds[index - 1]!)! < choiceOrder.get(choiceId)!,
      )
    ) {
      return false;
    }
    groupIds.add(group.equivalenceGroupId);
    groupedChoiceIds.push(...group.choiceIds);
  }

  return (
    groupedChoiceIds.length === decision.orderedChoiceIds.length &&
    new Set(groupedChoiceIds).size === decision.orderedChoiceIds.length &&
    decision.orderedChoiceIds.every((choiceId) => groupedChoiceIds.includes(choiceId))
  );
}

type ActiveResolutionDecisionSource = {
  resolutionDecision?: ResolutionDecisionToken;
  triggerSubstitutionDecision?: TriggerSubstitutionDecision;
};

export function getActiveResolutionDecisionToken(
  resolution: ActiveResolutionDecisionSource | undefined,
  _stage: string,
): ResolutionDecisionToken | undefined {
  if (!resolution) return undefined;
  if (resolution.resolutionDecision) return resolution.resolutionDecision;
  if (resolution.triggerSubstitutionDecision) {
    return {
      decisionId: resolution.triggerSubstitutionDecision.decisionId,
      revision: resolution.triggerSubstitutionDecision.revision,
    };
  }
  return undefined;
}

export function matchesActiveResolutionDecisionToken(
  resolution: ActiveResolutionDecisionSource | undefined,
  stage: string,
  expected: ResolutionDecisionToken | undefined,
): boolean {
  const current = getActiveResolutionDecisionToken(resolution, stage);
  if (!current) return !expected;
  if (!expected) return false;
  return current.decisionId === expected.decisionId && current.revision === expected.revision;
}
