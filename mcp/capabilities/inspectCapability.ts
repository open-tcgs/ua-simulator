import fs from 'node:fs';
import path from 'node:path';
import { actionHandlers } from '../../src/game/actions';
import { CONDITION_REGISTRY } from '../../src/game/effectResolver/conditions';
import {
  getEngineVersionInfo,
  resolveRootDir,
  safeReadJson,
  safeReadText,
  type EngineVersionInfo,
} from '../meta/provenance';

const DIGEST_REL_PATH = 'docs/ENGINE_DIGEST.md';
const CAPABILITIES_REL_PATH = 'capabilities/ENGINE_CAPABILITIES.json';

function loadEngineCapabilities() {
  return {
    actionTypes: new Set([
      ...Object.keys(actionHandlers),
      'moveLookedCards',
      'playLookedCards',
      'chooseLookedCardsDestination',
    ]),
    conditionTypes: new Set(Object.keys(CONDITION_REGISTRY)),
  };
}

interface CapabilityActionShape {
  type: string;
  requiredFields: string[];
  optionalFields: string[];
}

interface CapabilityConditionShape {
  type: string;
  fields: string[];
}

interface CapabilityExecutionPattern {
  name: string;
  description: string;
  trigger: string;
  consumers: string[];
  example: Record<string, unknown>;
}

interface EngineCapabilitiesDocument {
  generatedAt?: string;
  sourceCommit?: string;
  actionTypes?: CapabilityActionShape[];
  conditionTypes?: CapabilityConditionShape[];
  enums?: Record<string, string[]>;
  executionPatterns?: CapabilityExecutionPattern[];
  invariants?: string[];
}

export interface InspectCapabilityInput {
  query?: string;
  category?: 'all' | 'action' | 'condition' | 'pattern' | 'enum' | 'invariant';
  includeDigest?: boolean;
}

export interface CapabilityFreshness {
  capabilitiesPath: string;
  digestPath: string;
  generatedAt: string | null;
  sourceCommit: string | null;
  matchesHeadCommit: boolean | null;
  version: EngineVersionInfo;
}

export type CapabilitySupportStatus = 'registered' | 'documented_only' | 'unsupported';

export interface InspectCapabilityResult {
  found: boolean;
  supportStatus: CapabilitySupportStatus;
  query: string | null;
  category: string;
  freshness: CapabilityFreshness;
  runtimeRegistration: {
    actionHandlerRegistered: boolean;
    conditionRegistryRegistered: boolean;
    totalActionTypes: number;
    totalConditionTypes: number;
  };
  match?: {
    actions: CapabilityActionShape[];
    conditions: CapabilityConditionShape[];
    patterns: CapabilityExecutionPattern[];
    enums: Record<string, string[]>;
    invariants: string[];
    sourceLocations: string[];
    digestSections: Array<{ heading: string; content: string }>;
  };
  indexSummary?: {
    actionTypes: string[];
    conditionTypes: string[];
    executionPatterns: string[];
    enums: string[];
    invariantCount: number;
  };
  suggestions?: string[];
  gapGuidance?: {
    gapType: 'unsupported_capability';
    message: string;
    doNotModifyEngine: true;
  };
}

interface DigestSection {
  heading: string;
  content: string;
}

function parseDigestSections(markdown: string | null): DigestSection[] {
  if (!markdown) return [];
  const lines = markdown.split('\n');
  const sections: DigestSection[] = [];
  let currentHeading = '';
  let buffer: string[] = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (currentHeading) {
        sections.push({ heading: currentHeading, content: buffer.join('\n').trim() });
      }
      currentHeading = line.slice(3).trim();
      buffer = [];
    } else if (currentHeading) {
      buffer.push(line);
    }
  }
  if (currentHeading) {
    sections.push({ heading: currentHeading, content: buffer.join('\n').trim() });
  }
  return sections;
}

function findMatchingDigestSections(sections: DigestSection[], needle: string): DigestSection[] {
  const lower = needle.toLowerCase();
  const matched = sections.filter(
    (section) =>
      section.heading.toLowerCase().includes(lower) ||
      section.content.toLowerCase().includes(lower),
  );
  return matched.slice(0, 4).map((section) => ({
    heading: section.heading,
    content:
      section.content.length > 2000
        ? `${section.content.slice(0, 2000)}\n...[truncated]`
        : section.content,
  }));
}

function searchSourcePatterns(rootDir: string, query: string): string[] {
  const files = [
    'types/actions',
    'types/rules/conditions',
    'game/actions',
    'game/effectResolver/conditions',
  ].flatMap((dir) => {
    const base = path.join('src', dir);
    const full = path.join(rootDir, base);
    if (!fs.existsSync(full)) return [];
    return fs
      .readdirSync(full, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .map((file) => path.join(base, file));
  });
  const matches: string[] = [];
  for (const relPath of files) {
    if (relPath.endsWith('.test.ts')) continue;
    const content = safeReadText(path.join(rootDir, relPath));
    if (!content?.includes(query)) continue;
    matches.push(relPath);
    if (matches.length >= 8) break;
  }
  return matches;
}

function resolveSourceLocations(rootDir: string, query: string): string[] {
  const candidates = [
    path.join('src', 'types', 'actions', `${query}.ts`),
    path.join('src', 'types', 'actions', `${query}Schema.ts`),
    path.join('src', 'game', 'actions', `${query}.ts`),
    path.join('src', 'types', 'rules', 'conditions', `${query}.ts`),
    path.join('src', 'game', 'effectResolver', 'conditions', `${query}.ts`),
  ];
  const found = candidates.filter((relPath) => fs.existsSync(path.join(rootDir, relPath)));
  return found.length > 0 ? found : searchSourcePatterns(rootDir, query);
}

function buildFreshness(rootDir: string, doc: EngineCapabilitiesDocument): CapabilityFreshness {
  const version = getEngineVersionInfo(rootDir);
  const sourceCommit = doc.sourceCommit ?? null;
  const matchesHeadCommit =
    sourceCommit && version.shortSha ? version.shortSha.startsWith(sourceCommit) : null;

  return {
    capabilitiesPath: CAPABILITIES_REL_PATH,
    digestPath: DIGEST_REL_PATH,
    generatedAt: doc.generatedAt ?? null,
    sourceCommit,
    matchesHeadCommit,
    version,
  };
}

function collectSuggestions(doc: EngineCapabilitiesDocument, query: string): string[] {
  const lower = query.toLowerCase();
  const allNames = [
    ...(doc.actionTypes ?? []).map((item) => item.type),
    ...(doc.conditionTypes ?? []).map((item) => item.type),
    ...(doc.executionPatterns ?? []).map((item) => item.name),
    ...Object.keys(doc.enums ?? {}),
  ];
  const substr = allNames.filter((name) => name.toLowerCase().includes(lower));
  return [...new Set(substr)].slice(0, 10);
}

function matchEnumsInDoc(
  enums: Record<string, string[]>,
  lowerQuery: string,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(enums).filter(
      ([name, values]) =>
        name.toLowerCase().includes(lowerQuery) ||
        values.some((v) => v.toLowerCase() === lowerQuery),
    ),
  );
}

function filterListIf<T>(
  enabled: boolean,
  items: T[] | undefined,
  predicate: (item: T) => boolean,
): T[] {
  return enabled && items ? items.filter(predicate) : [];
}

function matchCapabilitiesInDoc(
  doc: EngineCapabilitiesDocument,
  category: string,
  lowerQuery: string,
) {
  const allOr = (target: string) => category === 'all' || category === target;
  return {
    actions: filterListIf(
      allOr('action'),
      doc.actionTypes,
      (item) => item.type.toLowerCase() === lowerQuery,
    ),
    conditions: filterListIf(
      allOr('condition'),
      doc.conditionTypes,
      (item) => item.type.toLowerCase() === lowerQuery,
    ),
    patterns: filterListIf(allOr('pattern'), doc.executionPatterns, (item) =>
      item.name.toLowerCase().includes(lowerQuery),
    ),
    enums: allOr('enum') ? matchEnumsInDoc(doc.enums ?? {}, lowerQuery) : {},
    invariants: filterListIf(allOr('invariant'), doc.invariants, (item) =>
      item.toLowerCase().includes(lowerQuery),
    ),
  };
}

function buildCapabilityIndexResult(
  category: string,
  freshness: CapabilityFreshness,
  live: ReturnType<typeof loadEngineCapabilities>,
  doc: EngineCapabilitiesDocument,
): InspectCapabilityResult {
  const include = (kind: string) => category === 'all' || category === kind;
  return {
    found: true,
    supportStatus: 'registered',
    query: null,
    category,
    freshness,
    runtimeRegistration: {
      actionHandlerRegistered: false,
      conditionRegistryRegistered: false,
      totalActionTypes: live.actionTypes.size,
      totalConditionTypes: live.conditionTypes.size,
    },
    indexSummary: {
      actionTypes: include('action') ? (doc.actionTypes ?? []).map((item) => item.type) : [],
      conditionTypes: include('condition')
        ? (doc.conditionTypes ?? []).map((item) => item.type)
        : [],
      executionPatterns: include('pattern')
        ? (doc.executionPatterns ?? []).map((item) => item.name)
        : [],
      enums: include('enum') ? Object.keys(doc.enums ?? {}) : [],
      invariantCount: include('invariant') ? (doc.invariants ?? []).length : 0,
    },
  };
}

function collectAliasSupportFlags(
  category: string,
  matched: ReturnType<typeof matchCapabilitiesInDoc>,
  actionRegistered: boolean,
  conditionRegistered: boolean,
) {
  const allow = (target: string) => category === 'all' || category === target;
  const registeredFlags = [
    allow('action') && actionRegistered,
    allow('condition') && conditionRegistered,
    allow('pattern') && matched.patterns.length > 0,
    allow('enum') && Object.keys(matched.enums).length > 0,
    allow('invariant') && matched.invariants.length > 0,
  ];
  const docFlags = [
    allow('action') && matched.actions.length > 0,
    allow('condition') && matched.conditions.length > 0,
  ];
  return {
    hasRegisteredSupport: registeredFlags.includes(true),
    hasStructuredDocMatch: docFlags.includes(true),
  };
}

function classifySupportStatus(params: {
  category: string;
  matched: ReturnType<typeof matchCapabilitiesInDoc>;
  digestSections: DigestSection[];
  actionRegistered: boolean;
  conditionRegistered: boolean;
}): {
  found: boolean;
  supportStatus: CapabilitySupportStatus;
  scopedDigestSections: DigestSection[];
} {
  const { category, matched, digestSections, actionRegistered, conditionRegistered } = params;
  const { hasRegisteredSupport, hasStructuredDocMatch } = collectAliasSupportFlags(
    category,
    matched,
    actionRegistered,
    conditionRegistered,
  );
  const allowDigest = category === 'all' || hasRegisteredSupport || hasStructuredDocMatch;
  const scopedDigestSections = allowDigest ? digestSections : [];

  if (hasRegisteredSupport) {
    return { found: true, supportStatus: 'registered', scopedDigestSections };
  }
  if (hasStructuredDocMatch || (category === 'all' && scopedDigestSections.length > 0)) {
    return { found: true, supportStatus: 'documented_only', scopedDigestSections };
  }
  return { found: false, supportStatus: 'unsupported', scopedDigestSections: [] };
}

function buildMissingCapabilityResult(params: {
  query: string;
  category: string;
  freshness: CapabilityFreshness;
  live: ReturnType<typeof loadEngineCapabilities>;
  doc: EngineCapabilitiesDocument;
  actionRegistered: boolean;
  conditionRegistered: boolean;
}): InspectCapabilityResult {
  const { query, category, freshness, live, doc, actionRegistered, conditionRegistered } = params;
  const categoryScope = category === 'all' ? '' : ` under category '${category}'`;
  return {
    found: false,
    supportStatus: 'unsupported',
    query,
    category,
    freshness,
    runtimeRegistration: {
      actionHandlerRegistered: actionRegistered,
      conditionRegistryRegistered: conditionRegistered,
      totalActionTypes: live.actionTypes.size,
      totalConditionTypes: live.conditionTypes.size,
    },
    suggestions: collectSuggestions(doc, query),
    gapGuidance: {
      gapType: 'unsupported_capability',
      message: `Capability '${query}' is not registered${categoryScope} in live engine capabilities or ENGINE_CAPABILITIES.json.`,
      doNotModifyEngine: true,
    },
  };
}

function buildFoundCapabilityResult(params: {
  rootDir: string;
  query: string;
  category: string;
  freshness: CapabilityFreshness;
  live: ReturnType<typeof loadEngineCapabilities>;
  matched: ReturnType<typeof matchCapabilitiesInDoc>;
  classification: ReturnType<typeof classifySupportStatus>;
  actionRegistered: boolean;
  conditionRegistered: boolean;
}): InspectCapabilityResult {
  const {
    rootDir,
    query,
    category,
    freshness,
    live,
    matched,
    classification,
    actionRegistered,
    conditionRegistered,
  } = params;
  const canonical = [...live.actionTypes, ...live.conditionTypes].find(
    (name) => name.toLowerCase() === query.toLowerCase(),
  );
  return {
    found: true,
    supportStatus: classification.supportStatus,
    query,
    category,
    freshness,
    runtimeRegistration: {
      actionHandlerRegistered: actionRegistered,
      conditionRegistryRegistered: conditionRegistered,
      totalActionTypes: live.actionTypes.size,
      totalConditionTypes: live.conditionTypes.size,
    },
    match: {
      ...matched,
      sourceLocations:
        classification.supportStatus === 'registered' && canonical
          ? resolveSourceLocations(rootDir, canonical)
          : [],
      digestSections: classification.scopedDigestSections,
    },
  };
}

export function inspectCapability(
  input: InspectCapabilityInput = {},
  rootDirInput?: string,
): InspectCapabilityResult {
  const rootDir = resolveRootDir(rootDirInput);
  const category = input.category ?? 'all';
  const query = input.query?.trim() || null;
  const doc =
    safeReadJson<EngineCapabilitiesDocument>(path.join(rootDir, CAPABILITIES_REL_PATH)) ?? {};
  const live = loadEngineCapabilities();
  const freshness = buildFreshness(rootDir, doc);

  if (!query) return buildCapabilityIndexResult(category, freshness, live, doc);

  const lower = query.toLowerCase();
  const matched = matchCapabilitiesInDoc(doc, category, lower);
  const digestText =
    input.includeDigest === false ? null : safeReadText(path.join(rootDir, DIGEST_REL_PATH));
  const digestSections = findMatchingDigestSections(parseDigestSections(digestText), query);
  const actionRegistered = [...live.actionTypes].some((t) => t.toLowerCase() === lower);
  const conditionRegistered = [...live.conditionTypes].some((t) => t.toLowerCase() === lower);
  const classification = classifySupportStatus({
    category,
    matched,
    digestSections,
    actionRegistered,
    conditionRegistered,
  });

  if (!classification.found) {
    return buildMissingCapabilityResult({
      query,
      category,
      freshness,
      live,
      doc,
      actionRegistered,
      conditionRegistered,
    });
  }

  return buildFoundCapabilityResult({
    rootDir,
    query,
    category,
    freshness,
    live,
    matched,
    classification,
    actionRegistered,
    conditionRegistered,
  });
}
