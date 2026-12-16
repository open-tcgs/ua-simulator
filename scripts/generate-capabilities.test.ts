import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL_ACTION_TYPES } from '../src/types/actions/actionTypes';
import { CardChoiceSchema, EffectActionSchema } from '../src/types/actions/schemas';
import { ProtectionRuleSchema } from '../src/types/rules/protection';
import {
  matchesSnapshot,
  EXECUTION_PATTERNS,
  extractActionFields,
  extractEnums,
  extractConditionFields,
  extractInvariants,
} from './generate-capabilities';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('deterministic capability snapshot', () => {
  it('rejects corruption, digest drift and unexpected fields', () => {
    const output = { digestSha256: 'current' };
    expect(matchesSnapshot('{invalid', output)).toBe(false);
    expect(matchesSnapshot(JSON.stringify(output), output)).toBe(true);
    expect(matchesSnapshot(JSON.stringify({ digestSha256: 'old' }), output)).toBe(false);
    expect(matchesSnapshot(JSON.stringify({ ...output, generatedAt: 'yesterday' }), output)).toBe(
      false,
    );
  });
});

describe('generate-capabilities action shapes', () => {
  it('derives canonical action fields from their schemas', () => {
    const fields = extractActionFields();
    expect(fields.get('scheduleDelayedAbility')?.optionalFields).toContain('isInteractive');
    expect(fields.get('sideline')?.optionalFields).toContain('requiresTargetOnEventPlay');

    expect(fields.get('sideline')?.optionalFields).toContain('conditionalRestrictions');
    expect(fields.get('placeUnder')?.optionalFields).toContain('saveResultAs');
    expect(
      EXECUTION_PATTERNS.find((pattern) => pattern.name === 'savedResultConditionalRestrictions')
        ?.example,
    ).toMatchObject({
      actions: [
        { type: 'placeUnder', saveResultAs: 'placedMystere' },
        {
          type: 'sideline',
          conditionalRestrictions: [
            {
              conditions: [{ type: 'savedResultCount', resultKey: 'placedMystere' }],
              restrictions: { bpMax: 4000 },
            },
          ],
        },
      ],
    });
    expect(fields.get('draw')).toEqual({
      requiredFields: ['type'],
      optionalFields: expect.arrayContaining([
        'conditions',
        'executeIfCount',
        'count',
        'dynamicCount',
        'targetPlayer',
        'drawChoice',
      ]),
    });
    expect(fields.get('moveToZone')).toEqual({
      requiredFields: expect.arrayContaining(['type', 'target', 'destinationZone']),
      optionalFields: expect.arrayContaining([
        'count',
        'restrictions',
        'moveLocation',
        'resultKey',
      ]),
    });
    expect(fields.get('scheduleDelayedAbility')).toEqual({
      requiredFields: expect.arrayContaining([
        'type',
        'delayedAbility',
        'triggerPlayer',
        'duration',
      ]),
      optionalFields: expect.arrayContaining(['resultKey']),
    });
    expect(fields.get('scheduleDelayedAbility')?.requiredFields).not.toContain('resultKey');
    expect(fields.get('switchState')?.requiredFields).toEqual(
      expect.arrayContaining(['type', 'state']),
    );
    expect(fields.get('switchState')?.optionalFields).toEqual(
      expect.arrayContaining(['count', 'restrictions']),
    );
    expect(fields.get('triggerAbility')?.optionalFields).toEqual(
      expect.arrayContaining(['target', 'abilityTiming', 'conditions', 'asSource']),
    );
    expect(fields.get('replacementEffect')).toEqual({
      requiredFields: ['type', 'effectType'],
      optionalFields: expect.arrayContaining([
        'directRaidBaseRestrictions',
        'departureCauses',
        'replacementRestrictions',
        'replacementCost',
      ]),
    });
  });

  it('discovers factory and deck-window action schemas', () => {
    expect([...extractActionFields().keys()]).toEqual(
      expect.arrayContaining([
        'gainAbility',
        'replacementEffect',
        'delayedTrigger',
        'lookAtTopDeck',
      ]),
    );
  });

  it('includes inherited condition fields and the recursive anyOf schema', () => {
    const fields = extractConditionFields();
    expect(fields.get('attackCount')).toEqual(
      expect.arrayContaining(['type', 'targetField', 'operator', 'value']),
    );
    expect(fields.get('cardExists')).toContain('restrictions');
    expect(fields.get('anyOf')).toEqual(['type', 'conditions']);
  });

  it('extracts the numbered Raid rules and their guidance without later sections', () => {
    const rules = extractInvariants();
    expect(rules.filter((rule) => /^\d+\./.test(rule))).toHaveLength(4);
    expect(rules[0]).toContain('Keyword');
    expect(rules.at(-1)).toContain('Raid gating');
  });

  it('includes ordinary and special destinations and replacement-effect vocabulary', () => {
    const enums = extractEnums();
    expect(Object.keys(enums).sort()).toEqual(
      [
        'AbilityTiming',
        'TriggerType',
        'ActionType',
        'ConditionType',
        'Zones',
        'DestinationZone',
        'TargetType',
        'Duration',
        'ReplacementEffectType',
        'CardColor',
        'TopDeckDestination',
        'TopDeckVisibility',
        'TopDeckOrderMode',
        'TopDeckDeckOwner',
        'DeckWindowDecisionOwner',
        'TopDeckResultSource',
      ].sort(),
    );
    expect(enums.ActionType).toEqual(ALL_ACTION_TYPES);
    expect(enums.TopDeckOrderMode).toContain('chooseOrder');
    expect(enums.DeckWindowDecisionOwner).toContain('deckOwner');
    expect(enums.CardColor).toContain('purple');
    expect(enums.DestinationZone).toEqual(
      expect.arrayContaining(['frontLine', 'energyLine', 'hand', 'deck', 'otherLine', 'none']),
    );
    expect(enums.ReplacementEffectType).toEqual(
      expect.arrayContaining([
        'battleLossToEnergyLine',
        'battleLossToRemoval',
        'battleLossToHand',
        'battleLossToDeckBottom',
        'battleLossHandToDeckBottom',
        'placeTopDeckUnderInstead',
      ]),
    );
  });
});

it('generates the conditional attacker blocker restriction pattern', () => {
  expect(EXECUTION_PATTERNS).toContainEqual(
    expect.objectContaining({
      name: 'conditionalAttackerBlockingRestriction',
      example: expect.objectContaining({
        timing: 'continuous',
        combatRestrictions: [{ unblockableBy: { isRaided: true } }],
      }),
    }),
  );
});

it('validates the digest examples against their owning schemas', () => {
  const digest = readFileSync(path.join(ROOT_DIR, 'docs/ENGINE_DIGEST.md'), 'utf8').replaceAll(
    '\r\n',
    '\n',
  );
  const sample = (heading: string) =>
    digest.split(heading)[1].split('```json\n')[1].split('```')[0];
  const choices = JSON.parse(sample('**Conditional Branches**:'));
  CardChoiceSchema.array().parse(choices.choices ?? choices);
  const actions = JSON.parse('{' + sample('### The `lastMovedCardMatch` Pattern') + '}').actions;
  EffectActionSchema.array().parse(actions);
  const protection = JSON.parse(
    sample('### Example: Protection against Opponent Effects that reduce BP'),
  ).protection[0];
  expect(ProtectionRuleSchema.parse(protection).modifierSign).toBe('negative');
});
