import { describe, expect, it } from 'vitest';
import {
  matchesName,
  matchesAffinity,
  isJapaneseCard,
  isJapaneseCardNumber,
  extractCardSerialStem,
  isApCardNumber,
  isActionPointCard,
} from './card-utils';
import type { CardDefinitionLike } from '@core-types';

describe('matchesName', () => {
  const card: CardDefinitionLike = {
    cardNumber: 'UE15BT/EVA-1-080',
    name: 'Prototype Test Type-01 Advanced Phase',
    aliases: ['Pilot One & Unit-01', 'Test Type-01'],
  };

  describe('Legacy String Matches (Backward Compatibility)', () => {
    it('matches exact card name', () => {
      expect(matchesName(card, 'Prototype Test Type-01 Advanced Phase')).toBe(true);
    });

    it('matches card number (definition ID)', () => {
      expect(matchesName(card, 'UE15BT/EVA-1-080')).toBe(true);
    });

    it('does not match alternate card numbers as name aliases', () => {
      expect(
        matchesName(
          { ...card, alternateCardNumbers: ['UE15BT/EVA-1-080-ALT1'] },
          'UE15BT/EVA-1-080-ALT1',
        ),
      ).toBe(false);
    });

    it('matches exact alias', () => {
      expect(matchesName(card, 'Test Type-01')).toBe(true);
      expect(matchesName(card, 'Pilot One & Unit-01')).toBe(true);
    });

    it('returns false for non-matching strings', () => {
      expect(matchesName(card, 'Prototype Test Type-01')).toBe(false);
      expect(matchesName(card, 'Pilot Two')).toBe(false);
    });
  });

  describe('Explicit Exact Matches', () => {
    it('matches exact card name', () => {
      expect(
        matchesName(card, { type: 'exact', value: 'Prototype Test Type-01 Advanced Phase' }),
      ).toBe(true);
    });

    it('matches card number', () => {
      expect(matchesName(card, { type: 'exact', value: 'UE15BT/EVA-1-080' })).toBe(true);
    });

    it('matches exact alias', () => {
      expect(matchesName(card, { type: 'exact', value: 'Test Type-01' })).toBe(true);
    });

    it('returns false for non-matching exact values', () => {
      expect(matchesName(card, { type: 'exact', value: 'Prototype Test Type-01' })).toBe(false);
      expect(matchesName(card, { type: 'exact', value: '' })).toBe(false);
    });
  });

  describe('Regex Matches', () => {
    it('matches prefix via regex', () => {
      expect(matchesName(card, { type: 'regex', value: '^Prototype Test Type-01' })).toBe(true);
    });

    it('matches suffix via regex', () => {
      expect(matchesName(card, { type: 'regex', value: 'Advanced Phase$' })).toBe(true);
    });

    it('matches on aliases via regex', () => {
      expect(matchesName(card, { type: 'regex', value: '^Pilot One' })).toBe(true);
      expect(matchesName(card, { type: 'regex', value: 'Type-01$' })).toBe(true);
    });

    it('returns false for non-matching regex pattern', () => {
      expect(matchesName(card, { type: 'regex', value: '^Pilot Two' })).toBe(false);
    });

    it('safely returns false and logs on invalid regex pattern', () => {
      expect(matchesName(card, { type: 'regex', value: '[Invalid Regex' })).toBe(false);
    });
  });

  describe('Array of Patterns', () => {
    it('matches if any pattern in the array matches', () => {
      expect(
        matchesName(card, [
          'Pilot Two',
          { type: 'exact', value: 'Pilot Three' },
          { type: 'regex', value: '^Prototype Test Type-01' },
        ]),
      ).toBe(true);
    });

    it('returns false if no pattern in the array matches', () => {
      expect(
        matchesName(card, [
          'Pilot Two',
          { type: 'exact', value: 'Pilot Three' },
          { type: 'regex', value: '^Prototype Proto' },
        ]),
      ).toBe(false);
    });
  });

  describe('Falsy and Empty Inputs', () => {
    it('returns false for empty pattern', () => {
      expect(matchesName(card, '')).toBe(false);
    });
  });

  describe('matchesAffinity', () => {
    it('matches exact affinity with no special separators', () => {
      expect(matchesAffinity('SampleFK', 'SampleFK')).toBe(true);
    });

    it('matches comma-separated affinities', () => {
      expect(matchesAffinity('[SampleFK], [Student]', 'SampleFK')).toBe(true);
      expect(matchesAffinity('[SampleFK], [Student]', 'Student')).toBe(true);
      expect(matchesAffinity('[SampleFK], [Student]', 'Teacher')).toBe(false);
    });

    it('matches full-width slash separated affinities', () => {
      expect(matchesAffinity('Elysion／Counters', 'Elysion')).toBe(true);
      expect(matchesAffinity('Elysion／Counters', 'Counters')).toBe(true);
      expect(matchesAffinity('Elysion／Counters', 'Aegis')).toBe(false);
    });

    it('matches half-width slash separated affinities', () => {
      expect(
        matchesAffinity('Holy Britannian Empire / Royal Guards', 'Holy Britannian Empire'),
      ).toBe(true);
      expect(matchesAffinity('Holy Britannian Empire / Royal Guards', 'Royal Guards')).toBe(true);
    });

    it('handles empty and undefined inputs gracefully', () => {
      expect(matchesAffinity(undefined, 'SampleFK')).toBe(false);
      expect(matchesAffinity('', 'SampleFK')).toBe(false);
      expect(matchesAffinity('SampleFK', '')).toBe(false);
      expect(matchesAffinity('SampleFK', '   ')).toBe(false);
      expect(matchesAffinity('SampleFK', '[]')).toBe(false);
    });

    it('matches case-insensitively', () => {
      expect(matchesAffinity('Shared Power', 'Shared power')).toBe(true);
      expect(matchesAffinity('Shared power', 'Shared Power')).toBe(true);
      expect(matchesAffinity('[SHARED POWER]', 'shared power')).toBe(true);
      expect(matchesAffinity('shared power', 'SHARED POWER')).toBe(true);
    });

    it('handles whitespace trimming on card affinities and target affinity', () => {
      expect(matchesAffinity('  Shared Power  ', 'Shared Power')).toBe(true);
      expect(matchesAffinity('Shared Power', '  Shared Power  ')).toBe(true);
      expect(matchesAffinity(' [Shared Power] , [Sample High] ', 'Shared Power')).toBe(true);
    });

    it('ignores trailing delimiters and empty tokens', () => {
      expect(matchesAffinity('Shared Power,', 'Shared Power')).toBe(true);
      expect(matchesAffinity('Shared Power/', 'Shared Power')).toBe(true);
      expect(matchesAffinity('Shared Power／', 'Shared Power')).toBe(true);
      expect(matchesAffinity('Shared Power, , Sample High', 'Sample High')).toBe(true);
      expect(matchesAffinity('Shared Power,', '')).toBe(false);
      expect(matchesAffinity('Shared Power,', ' ')).toBe(false);
    });
  });

  describe('isJapaneseCardNumber', () => {
    it('returns false for North American releases', () => {
      expect(isJapaneseCardNumber('UE14BT/NIK-1-001')).toBe(false);
      expect(isJapaneseCardNumber('UEPR/NIK-1-001')).toBe(false);
      expect(isJapaneseCardNumber('UE01BT_BLC-1-001')).toBe(false);
      expect(isJapaneseCardNumber('UP01BT/NIK-2-015')).toBe(false);
      expect(isJapaneseCardNumber('UP01BT/NIK-2-015-ALT1')).toBe(false);
      expect(isJapaneseCardNumber('UP01BT_NIK-2-015')).toBe(false);
      expect(isJapaneseCardNumber('UPPR/NIK-2-015')).toBe(false);
    });

    it('returns true for Japanese product prefixes (UA, PC, EX, promos)', () => {
      expect(isJapaneseCardNumber('UA18BT/NIK-1-001')).toBe(true);
      expect(isJapaneseCardNumber('UA18ST/NIK-1-101')).toBe(true);
      expect(isJapaneseCardNumber('PC02BT/NIK-2-001')).toBe(true);
      expect(isJapaneseCardNumber('UAPR/NIK-1-001')).toBe(true);
      expect(isJapaneseCardNumber('PCPR/NIK-1-001')).toBe(true);
      expect(isJapaneseCardNumber('UAPB/NIK-AP01')).toBe(true);
      expect(isJapaneseCardNumber('EX01BT/OA-1-001')).toBe(true);
    });

    it('returns true for bare series-slash card numbers', () => {
      expect(isJapaneseCardNumber('NIK/1-001')).toBe(true);
      expect(isJapaneseCardNumber('NIK_1-001')).toBe(true);
      expect(isJapaneseCardNumber('NIK-1-009')).toBe(true);
    });

    it('returns false for null/undefined/empty', () => {
      expect(isJapaneseCardNumber(null)).toBe(false);
      expect(isJapaneseCardNumber(undefined)).toBe(false);
      expect(isJapaneseCardNumber('')).toBe(false);
    });
  });

  describe('extractCardSerialStem', () => {
    const matrix = [
      ['UE14BT/NIK-1-001', 'NIK-1-001'],
      ['UA18BT/NIK-1-001', 'NIK-1-001'],
      ['UA18ST/NIK-1-101', 'NIK-1-101'],
      ['PC02BT/NIK-2-001', 'NIK-2-001'],
      ['NIK/1-001', 'NIK-1-001'],
      ['NIK_1-001', 'NIK-1-001'],
      ['UE14BT/NIK-1-AP01', 'NIK-1-AP01'],
      ['UA18BT/NIK-1-AP01', 'NIK-1-AP01'],
      ['PC02BT/NIK-AP01', 'NIK-AP01'],
      ['UEPR/NIK-1-001', 'NIK-1-001'],
      ['UAPR/NIK-1-001', 'NIK-1-001'],
      ['UAPR/NIK-P-001', 'NIK-P-001'],
      ['UE14BT/NIK-1-001-ALT1', 'NIK-1-001'],
      ['PC02BT/NIK-2-001_p1', 'NIK-2-001'],
      ['NIK/1-AP06-S', 'NIK-1-AP06'],
      ['UA56BT/TTG-1-001', 'TTG-1-001'],
      ['UE01BT/BLC-1-001', 'BLC-1-001'],
      ['UA01DC-BLC-4-082', 'BLC-4-082'],
      ['UA01DC/BLC-4-082', 'BLC-4-082'],
      ['UA04NC-BLC-3-006', 'BLC-3-006'],
      ['UE01NC/BLC-3-006', 'BLC-3-006'],
    ];

    it.each(matrix)('extracts stem from %s -> %s', (input, expected) => {
      expect(extractCardSerialStem(input)).toBe(expected);
    });

    it('handles falsy input safely', () => {
      expect(extractCardSerialStem(null)).toBe('');
      expect(extractCardSerialStem(undefined)).toBe('');
      expect(extractCardSerialStem('')).toBe('');
    });
  });

  describe('isJapaneseCard', () => {
    it('evaluates string inputs', () => {
      expect(isJapaneseCard('UE14BT/NIK-1-001')).toBe(false);
      expect(isJapaneseCard('UP01BT/NIK-2-015')).toBe(false);
      expect(isJapaneseCard('PC02BT/NIK-2-001')).toBe(true);
      expect(isJapaneseCard('PC02BT-NIK-2-025')).toBe(true);
      expect(isJapaneseCard('NIK/1-001')).toBe(true);
      expect(isJapaneseCard('NIK-1-009')).toBe(true);
    });

    it('respects explicit language tags', () => {
      expect(isJapaneseCard({ language: 'ja', cardNumber: 'UE14BT/NIK-1-001' })).toBe(true);
      expect(isJapaneseCard({ language: 'en', cardNumber: 'PC02BT/NIK-2-001' })).toBe(false);
    });

    it('detects /jp/ imageSrc asset URLs as Japanese', () => {
      expect(
        isJapaneseCard({
          cardNumber: 'UE14BT/NIK-1-001',
          imageSrc: 'https://example.invalid/jp/NIK_1-001.webp',
        }),
      ).toBe(true);
    });

    it('identifies standard NA English cards as non-Japanese', () => {
      expect(
        isJapaneseCard({
          cardNumber: 'UE14BT/NIK-1-001',
          imageSrc: 'https://example.invalid/UE14BT_NIK-1-001.webp',
        }),
      ).toBe(false);
    });

    it('identifies Japanese cards when language is missing but card number or image is JP', () => {
      expect(isJapaneseCard({ cardNumber: 'PC02BT/NIK-2-001' })).toBe(true);
      expect(isJapaneseCard({ cardNumber: 'PC02BT-NIK-2-025' })).toBe(true);
      expect(isJapaneseCard({ cardNumber: 'NIK/1-001' })).toBe(true);
      expect(isJapaneseCard({ cardNumber: 'NIK-1-009' })).toBe(true);
      expect(isJapaneseCard({ cardNumber: 'UA56BT/TTG-1-001' })).toBe(true);
      expect(isJapaneseCard({ cardNumber: 'UE14BT/NIK-1-009' })).toBe(false);
    });

    it('handles null and undefined safely', () => {
      expect(isJapaneseCard(null)).toBe(false);
      expect(isJapaneseCard(undefined)).toBe(false);
      expect(isJapaneseCard('')).toBe(false);
    });
  });

  describe('isApCardNumber', () => {
    describe('recognizes standard AP card numbers', () => {
      it('recognizes standard JP booster AP card numbers', () => {
        expect(isApCardNumber('UA31BT-MMM-1-AP01')).toBe(true);
        expect(isApCardNumber('UA31BT/MMM-1-AP01')).toBe(true);
        expect(isApCardNumber('UA56BT_TTG-1-AP04')).toBe(true);
        expect(isApCardNumber('UA56BT/TTG-1-AP12')).toBe(true);
        expect(isApCardNumber('UA01BT/CGH-1-AP01')).toBe(true);
      });

      it('recognizes standard EN booster AP card numbers', () => {
        expect(isApCardNumber('UE14BT/NIK-1-AP01')).toBe(true);
        expect(isApCardNumber('UE14BT_NIK-1-AP01')).toBe(true);
        expect(isApCardNumber('UE10BT/AOT-1-AP04')).toBe(true);
        expect(isApCardNumber('UE19BT/SMD-1-AP12')).toBe(true);
        expect(isApCardNumber('UE22BT/CSM-1-AP09')).toBe(true);
        expect(isApCardNumber('UEX04BT/HTR-2-AP01')).toBe(true);
      });

      it('recognizes starter deck AP card numbers', () => {
        expect(isApCardNumber('UE07ST/SAO-1-AP01')).toBe(true);
        expect(isApCardNumber('UE10ST/AOT-1-AP01')).toBe(true);
        expect(isApCardNumber('UE18ST/TKG-1-AP01')).toBe(true);
      });

      it('recognizes promo AP card numbers (JP and EN)', () => {
        expect(isApCardNumber('UAPR/DST-AP01')).toBe(true);
        expect(isApCardNumber('UAPR_DST-AP03')).toBe(true);
        expect(isApCardNumber('UAPR/MHA-AP01')).toBe(true);
        expect(isApCardNumber('UAPR/NIK-AP04')).toBe(true);
        expect(isApCardNumber('UAPR_MMM-1-AP01')).toBe(true);
        expect(isApCardNumber('UAPB-MMM-AP01')).toBe(true);
        expect(isApCardNumber('UEPR/SAO-AP01')).toBe(true);
        expect(isApCardNumber('UEPR/BCV-AP01')).toBe(true);
        expect(isApCardNumber('UEPR_HTR-AP01')).toBe(true);
      });

      it('recognizes alternate, signed, and parallel AP card numbers', () => {
        expect(isApCardNumber('UA31BT-MMM-1-AP01★')).toBe(true);
        expect(isApCardNumber('UA31BT-MMM-1-AP01-S')).toBe(true);
        expect(isApCardNumber('UEPR_KMY-AP02-ALT1')).toBe(true);
        expect(isApCardNumber('UEPR/KMY-AP02-ALT1')).toBe(true);
        expect(isApCardNumber('UE14BT_NIK-1-AP01_p1')).toBe(true);
        expect(isApCardNumber('UE14BT/NIK-1-AP01-p1')).toBe(true);
        expect(isApCardNumber('UE20BT/TSK-1-AP01-ALT1')).toBe(true);
      });

      it('recognizes short or bare serial formats and test fixture numbers', () => {
        expect(isApCardNumber('NIK-1-AP01')).toBe(true);
        expect(isApCardNumber('DST-AP01')).toBe(true);
        expect(isApCardNumber('AP01')).toBe(true);
        expect(isApCardNumber('AP-01')).toBe(true);
        expect(isApCardNumber('AP-001')).toBe(true);
        expect(isApCardNumber('JJK-AP-001')).toBe(true);
        expect(isApCardNumber('JJK-AP-002')).toBe(true);
      });

      it('normalizes backslashes and trims whitespace', () => {
        expect(isApCardNumber('UE14BT\\NIK-1-AP01')).toBe(true);
        expect(isApCardNumber('  UAPR/DST-AP01  ')).toBe(true);
      });

      it('recognizes promo AP cards whose serial omits AP (e.g. UAPR/NIK-P-004)', () => {
        expect(isApCardNumber('UAPR/NIK-P-004')).toBe(true);
        expect(isApCardNumber('UAPR_NIK-P-004')).toBe(true);
      });
    });

    describe('rejects non-AP card numbers that might trip up substring checks', () => {
      it('rejects promo character/event cards starting with UAPR or UAPB', () => {
        expect(isApCardNumber('UAPR/DST-P-001')).toBe(false);
        expect(isApCardNumber('UAPR/DST-P-002')).toBe(false);
        expect(isApCardNumber('UAPR/DST-P-003')).toBe(false);
        expect(isApCardNumber('UAPR/MHA-P-001')).toBe(false);
        expect(isApCardNumber('UAPR/MHA-P-002')).toBe(false);
        expect(isApCardNumber('UAPR/MHA-P-003')).toBe(false);
        expect(isApCardNumber('UAPR/MMM-P-001')).toBe(false);
        expect(isApCardNumber('UAPR-MMM-2-012')).toBe(false);
        expect(isApCardNumber('UAPB-QAO-001')).toBe(false);
        expect(isApCardNumber('UAPR/DST-1-052')).toBe(false);
        expect(isApCardNumber('UAPR/TTG-1-064')).toBe(false);
      });

      it('rejects standard character, event, and field cards', () => {
        expect(isApCardNumber('UE15BT/EVA-1-080')).toBe(false);
        expect(isApCardNumber('UE10BT/AOT-1-001')).toBe(false);
        expect(isApCardNumber('DST_1-073')).toBe(false);
        expect(isApCardNumber('EX15BT/BLC-4-065')).toBe(false);
        expect(isApCardNumber('EX15BT/BLC-4-065-ALT1')).toBe(false);
        expect(isApCardNumber('UEPR/QAP-001')).toBe(false);
        expect(isApCardNumber('UEPR/QAS-001')).toBe(false);
      });

      it('rejects card numbers where AP is embedded inside a word, series, or token', () => {
        expect(isApCardNumber('CAP-1-001')).toBe(false);
        expect(isApCardNumber('TAP-1-001')).toBe(false);
        expect(isApCardNumber('JAP-1-001')).toBe(false);
        expect(isApCardNumber('MAP-1-001')).toBe(false);
        expect(isApCardNumber('UA01BT/RAP-1-001')).toBe(false);
        expect(isApCardNumber('APPR-1-001')).toBe(false);
        expect(isApCardNumber('UE10BT/QAQ-1-APPLE')).toBe(false);
      });

      it('rejects card numbers that lack numeric AP suffixes', () => {
        expect(isApCardNumber('UE10BT/QAQ-1-AP')).toBe(false);
      });

      it('handles null, undefined, and empty strings safely', () => {
        expect(isApCardNumber(null)).toBe(false);
        expect(isApCardNumber(undefined)).toBe(false);
        expect(isApCardNumber('')).toBe(false);
        expect(isApCardNumber('   ')).toBe(false);
      });
    });
  });

  describe('isActionPointCard', () => {
    it('identifies AP cards by explicit type property', () => {
      expect(isActionPointCard({ type: 'AP' })).toBe(true);
      expect(isActionPointCard({ type: 'ap' })).toBe(true);
    });

    it('identifies AP cards by explicit rarity property', () => {
      expect(isActionPointCard({ rarity: 'AP' })).toBe(true);
      expect(isActionPointCard({ rarity: 'ap' })).toBe(true);
    });

    it('identifies AP cards by categoryData property', () => {
      expect(isActionPointCard({ categoryData: 'AP' })).toBe(true);
    });

    it('identifies AP cards by cardNumber', () => {
      expect(isActionPointCard({ cardNumber: 'UAPR/DST-AP01', type: 'character' })).toBe(true);
      expect(isActionPointCard({ cardNumber: 'UE14BT/NIK-1-AP01' })).toBe(true);
    });

    it('identifies AP cards by cardNo (ExBurst format)', () => {
      expect(isActionPointCard({ cardNo: 'UA31BT-MMM-1-AP01' })).toBe(true);
      expect(isActionPointCard({ cardNo: 'UAPR/DST-AP01' })).toBe(true);
    });

    it('rejects promo character cards (e.g. UAPR/DST-P-001)', () => {
      expect(
        isActionPointCard({
          cardNumber: 'UAPR/DST-P-001',
          type: 'character',
          rarity: 'SP',
        }),
      ).toBe(false);
      expect(
        isActionPointCard({
          cardNo: 'UAPR-MMM-2-012',
          type: 'Character',
          rarity: 'R',
        }),
      ).toBe(false);
    });

    it('rejects standard non-AP cards', () => {
      expect(
        isActionPointCard({
          cardNumber: 'UE10BT/AOT-1-001',
          type: 'character',
          rarity: 'C',
        }),
      ).toBe(false);
    });

    it('handles null and undefined safely', () => {
      expect(isActionPointCard(null)).toBe(false);
      expect(isActionPointCard(undefined)).toBe(false);
      expect(isActionPointCard({})).toBe(false);
    });
  });
});
