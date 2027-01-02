import type { CardDefinitionLike } from '../../types/card/publicTypes';
import type { NamePattern } from '../../types/rules/restrictions/shared';
import { getCardDefinitionId } from './card-access';

/** Rule names exclude lookup aliases and respect an active name replacement. */
export function getRuleCardNames(
  card: Pick<CardDefinitionLike, 'name' | 'treatedAsNames'>,
  effectiveName = card.name,
): readonly string[] {
  return effectiveName !== card.name ? [effectiveName] : (card.treatedAsNames ?? [card.name]);
}

/**
 * Checks if a card matches a target name, including its primary name and any aliases.
 * Supports string, array, exact match, and regular expression patterns.
 * @param card The card to check
 * @param pattern The name pattern to match against
 * @returns True if the card's name or any of its aliases match the pattern
 */
export function matchesName(
  card: CardDefinitionLike,
  pattern: NamePattern | NamePattern[],
  options?: { effectiveName?: string; additionalNames?: readonly string[] },
): boolean {
  if (!pattern) return false;

  if (Array.isArray(pattern)) {
    return pattern.some((p) => matchesName(card, p, options));
  }

  const effectiveName = options?.effectiveName ?? card.name;
  const primaryName = card.treatedAsNames ? undefined : effectiveName;
  const otherNames = withAdditionalNames(matchingAliases(card, effectiveName), options?.additionalNames);
  if (typeof pattern === 'string') return exactName(card, primaryName, otherNames, pattern);
  if (pattern.type === 'exact') return exactName(card, primaryName, otherNames, pattern.value);
  return pattern.type === 'regex' && regexName(primaryName, otherNames, pattern.value);
}

/**
 * Conditional aliases are extra names. Callers pass none while a live name
 * replacement is active, because a replacement replaces every other name.
 */
function withAdditionalNames(
  aliases: readonly string[] | undefined,
  additionalNames: readonly string[] | undefined,
) {
  if (!additionalNames?.length) return aliases;
  return [...(aliases ?? []), ...additionalNames];
}

function matchingAliases(card: CardDefinitionLike, effectiveName: string) {
  if (card.treatedAsNames) return getRuleCardNames(card, effectiveName);
  return effectiveName !== card.name
    ? card.aliases?.filter((alias) => alias !== card.name)
    : card.aliases;
}

function exactName(
  card: CardDefinitionLike,
  name: string | undefined,
  aliases: readonly string[] | undefined,
  value: string,
) {
  return name === value || getCardDefinitionId(card) === value || !!aliases?.includes(value);
}

function regexName(name: string | undefined, aliases: readonly string[] | undefined, val: string) {
  try {
    const rx = new RegExp(val);
    if (name !== undefined && rx.test(name)) return true;
    if (aliases?.some((alias) => rx.test(alias))) return true;
  } catch (e) {
    console.error(`[matchesName] Invalid regex pattern: ${val}`, e);
  }
  return false;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function splitAffinityLabels(affinities: string): string[] {
  return decodeHtmlEntities(affinities)
    .split(/[,/／|｜]/)
    .map((affinity) => affinity.trim().replace(/[[\]]/g, ''))
    .filter(Boolean);
}

export function getNormalizedAffinityTokens(affinities: string): string[] {
  return splitAffinityLabels(affinities).map((affinity) => affinity.toLowerCase());
}

export function collectDistinctAffinities(
  values: Iterable<string | undefined>,
  tokenContains: string,
): Array<{ key: string; label: string }> {
  const needle = tokenContains.toLowerCase();
  const labels = new Map<string, string>();
  for (const value of values) {
    for (const label of splitAffinityLabels(value ?? '')) {
      const key = label.toLowerCase();
      if (key !== '-' && key.includes(needle) && !labels.has(key)) labels.set(key, label);
    }
  }
  return Array.from(labels, ([key, label]) => ({ key, label }));
}

/**
 * Checks if a card has a specific affinity, handling potential brackets and multi-affinities.
 * @param cardAffinities The card's affinities string (e.g., "[Sample Group], [Student]")
 * @param targetAffinity The affinity to match (e.g., "Sample Group")
 * @returns True if the card has the target affinity
 */
export function matchesAffinity(
  cardAffinities: string | undefined,
  targetAffinity: string,
): boolean {
  if (!cardAffinities || !targetAffinity) return false;
  const decodedTarget = decodeHtmlEntities(targetAffinity);
  const cleanTarget = decodedTarget.replace(/[[\]]/g, '').trim().toLowerCase();
  if (!cleanTarget) return false;

  return getNormalizedAffinityTokens(cardAffinities).includes(cleanTarget);
}

/** Traitless cards have no affinity outside the allowed label. */
export function hasAffinityOtherThan(affinities: string | undefined, allowed: string): boolean {
  const allowedTokens = getNormalizedAffinityTokens(allowed);
  return getNormalizedAffinityTokens(affinities ?? '').some(
    (token) => token !== '-' && !allowedTokens.includes(token),
  );
}

const ENGLISH_CARD_NUMBER_PREFIX_PATTERN = /^(?:UE|UP(?:\d|PR|PB))/i;

/**
 * Checks if a printed card number represents an English release.
 */
export function isEnglishCardNumber(cardNumber?: string | null): boolean {
  if (!cardNumber) return false;
  const clean = cardNumber.toUpperCase().trim();
  if (ENGLISH_CARD_NUMBER_PREFIX_PATTERN.test(clean)) return true;
  if (clean.includes('/') || clean.includes('_')) {
    const prefix = clean.split(/[/_]/)[0];
    return ENGLISH_CARD_NUMBER_PREFIX_PATTERN.test(prefix);
  }
  return false;
}

/**
 * Checks if a printed card number represents a Japanese release.
 */
export function isJapaneseCardNumber(cardNumber?: string | null): boolean {
  if (!cardNumber) return false;
  const clean = cardNumber.toUpperCase().trim();
  if (isEnglishCardNumber(clean)) return false;
  if (/^(UA|PC|EX|PCPR|UAPR|UAPB)/.test(clean)) return true;
  if (clean.includes('/') || clean.includes('_')) {
    return true;
  }
  // Bare series numbers like NIK-1-009 or BLC-1-001
  if (/^[A-Z0-9]+-\d+-/.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Extracts the canonical card serial stem (e.g. "NIK-1-001") from any card number variant.
 * Normalizes across standard JP/EN set codes (UE14BT/, UA18BT/, PC02BT/), bare series slashes (NIK/1-001),
 * Action Points (UE14BT/NIK-1-AP01 -> NIK-1-AP01), and strips alternate/promo suffixes (-ALT1, _p1, -S).
 */
export function extractCardSerialStem(cardNumber?: string | null): string {
  if (!cardNumber) return '';
  let clean = cardNumber.toUpperCase().trim();
  // Strip alternate/parallel and signed suffixes: -ALT1, _p1, -p1, -S
  clean = clean.replace(/[-_](ALT|p)\d+$/i, '').replace(/-S$/i, '');
  // Normalize backslashes
  clean = clean.replace(/\\/g, '/');

  if (clean.includes('/')) {
    const [prefix, ...restParts] = clean.split('/');
    const rest = restParts.join('/');
    // If prefix is a product code (e.g. UE14BT, UA18ST, PC02BT, UEPR, UAPR, UAPB, EX01BT, UA04NC, UA01DC)
    if (/^[A-Z0-9]+(BT|ST|PR|PB|EX|EB|SB|NC|DC)\d*$/i.test(prefix)) {
      return rest;
    }
    // If prefix is series abbreviation and rest starts with set number (e.g. NIK/1-001)
    if (/^\d+-/.test(rest)) {
      return `${prefix}-${rest}`;
    }
    return rest.includes('-') ? rest : `${prefix}-${rest}`;
  }

  // No slash: e.g. UE14BT_NIK-1-001, UA01DC-BLC-4-082, or NIK_1-001
  const productMatch = clean.match(/^[A-Z0-9]+(BT|ST|PR|PB|EX|EB|SB|NC|DC)\d*[-_]([A-Z0-9]+-.*)$/i);
  if (productMatch) {
    return productMatch[2];
  }
  const seriesMatch = clean.match(/^([A-Z0-9]+)[-_](\d+-.*)$/i);
  if (seriesMatch) {
    return `${seriesMatch[1]}-${seriesMatch[2]}`;
  }
  return clean;
}

/**
 * Checks if a card or variant is a Japanese release.
 * Evaluates explicit language tags, physical image asset paths (/jp/), and card number prefixes.
 */
export function isJapaneseCard(
  card?:
    | (Pick<CardDefinitionLike, 'cardNumber'> & { language?: string; imageSrc?: string })
    | string
    | null,
): boolean {
  if (!card) return false;
  if (typeof card === 'string') {
    return isJapaneseCardNumber(card);
  }
  if (card.language === 'ja') return true;
  if (card.language === 'en') return false;
  if (card.imageSrc?.includes('/jp/')) return true;
  if (card.cardNumber) {
    return isJapaneseCardNumber(card.cardNumber);
  }
  return false;
}

/**
 * Action Point card number pattern.
 * Matches standard AP numbers (e.g., "UE14BT/NIK-1-AP01", "UA31BT-MMM-1-AP01", "UAPR/DST-AP01", "AP-001"),
 * including alternate/signed suffixes (e.g., "-ALT1", "_p1", "★", "-S"),
 * while avoiding false positives on promo card numbers containing "AP" (e.g., "UAPR/DST-P-001", "UAPR-MMM-2-012").
 */
const AP_CARD_NUMBER_REGEX = /(?:^|[-/_])AP-?\d+(?:[-_](?:ALT|p)\d+|[★*]|-S)?$/i;
const PROMO_AP_CARD_NUMBERS = new Set(['UAPR/NIK-P-004']);
const PRODUCT_PREFIX_SEPARATOR_REGEX = /^([A-Z0-9]+(?:BT|ST|PR|PB|EX|EB|SB|NC|DC)\d*)[-_]/i;

/**
 * Checks if a card number represents an Action Point (AP) card.
 */
export function isApCardNumber(cardNumber?: string | null): boolean {
  if (!cardNumber) return false;
  const clean = cardNumber.replace(/\\/g, '/').trim();
  const canonicalPromo = clean.replace(PRODUCT_PREFIX_SEPARATOR_REGEX, '$1/').toUpperCase();
  if (PROMO_AP_CARD_NUMBERS.has(canonicalPromo)) return true;
  return AP_CARD_NUMBER_REGEX.test(clean);
}

/**
 * Checks if a card or card-like object represents an Action Point (AP) card,
 * inspecting its type, rarity, and/or cardNumber.
 */
export function isActionPointCard(
  card?: {
    type?: string | null;
    cardNumber?: string | null;
    cardNo?: string | null;
    rarity?: string | null;
    categoryData?: string | null;
  } | null,
): boolean {
  if (!card) return false;
  if (card.type?.toUpperCase() === 'AP') return true;
  if (card.rarity?.toUpperCase() === 'AP') return true;
  if (card.categoryData?.toUpperCase() === 'AP') return true;
  return isApCardNumber(card.cardNumber ?? card.cardNo);
}

/** Compares the printed value, independent of reductions and alternate play profiles. */
export function matchesBaseRequiredEnergyBounds(
  requiredEnergy: number,
  {
    baseRequiredEnergyMin,
    baseRequiredEnergyMax,
  }: {
    baseRequiredEnergyMin?: number;
    baseRequiredEnergyMax?: number;
  },
): boolean {
  return (
    (baseRequiredEnergyMin === undefined || requiredEnergy >= baseRequiredEnergyMin) &&
    (baseRequiredEnergyMax === undefined || requiredEnergy <= baseRequiredEnergyMax)
  );
}
