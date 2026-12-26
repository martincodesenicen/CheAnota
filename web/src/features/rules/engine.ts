import type { ItemType, MatchField, RuleItem } from '@/common/api/types';
import { normalizeTagInput } from '@/common/lib/format';

export interface RuleSimulationResult {
  overrideType: ItemType | null;
  overrideTypeRuleName: string | null;
  assignListName: string | null;
  assignListRuleName: string | null;
  tags: string[];
  matchedRules: RuleItem[];
}

export function splitTerms(pattern: string): string[] {
  return pattern
    .split(',')
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
}

function stripWwwPrefix(host: string): string {
  const normalized = host.trim().replace(/^\.+|\.+$/g, '').toLowerCase();
  return normalized.startsWith('www.') ? normalized.slice(4) : normalized;
}

export function normalizeDomainPattern(term: string): string {
  const trimmed = term.trim();
  if (trimmed.length === 0) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const absoluteUri = new URL(trimmed);
      if (absoluteUri.protocol === 'http:' || absoluteUri.protocol === 'https:') {
        return stripWwwPrefix(absoluteUri.hostname);
      }
    } catch {
      // Continúa al fallback textual
    }
  }

  if (!trimmed.includes('://')) {
    try {
      const prefixedUri = new URL(`https://${trimmed}`);
      if (prefixedUri.hostname.trim().length > 0) {
        return stripWwwPrefix(prefixedUri.hostname);
      }
    } catch {
      // Continúa al fallback textual
    }
  }

  return stripWwwPrefix(trimmed);
}

export function normalizeRulePattern(matchField: MatchField, rawPattern: string): string {
  const terms = splitTerms(rawPattern);
  if (matchField !== 'UrlDomain') {
    return terms.join(', ');
  }

  const seen = new Set<string>();
  const normalizedDomains: string[] = [];

  for (const term of terms) {
    const domain = normalizeDomainPattern(term);
    if (!domain) continue;
    const key = domain.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalizedDomains.push(domain);
  }

  return normalizedDomains.join(', ');
}

function matchesContent(rawContent: string, pattern: string): boolean {
  if (rawContent.trim().length === 0) return false;
  const contentLower = rawContent.toLowerCase();
  return splitTerms(pattern).some((term) => contentLower.includes(term.toLowerCase()));
}

function matchesUrlDomain(url: string | null, pattern: string): boolean {
  if (!url || url.trim().length === 0) return false;

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = stripWwwPrefix(parsed.hostname);
  if (!host) return false;

  for (const rawTerm of splitTerms(pattern)) {
    const domain = normalizeDomainPattern(rawTerm);
    if (!domain) continue;
    if (host === domain || host.endsWith(`.${domain}`)) {
      return true;
    }
  }

  return false;
}

export function sortRulesByEvaluationOrder(rules: RuleItem[]): RuleItem[] {
  return [...rules].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;

    const aTime = Date.parse(a.createdAtUtc);
    const bTime = Date.parse(b.createdAtUtc);
    const safeATime = Number.isNaN(aTime) ? 0 : aTime;
    const safeBTime = Number.isNaN(bTime) ? 0 : bTime;
    if (safeATime !== safeBTime) return safeATime - safeBTime;

    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

export function evaluateRules(
  rules: RuleItem[],
  rawContent: string,
  url: string | null,
): RuleSimulationResult {
  const orderedEnabled = sortRulesByEvaluationOrder(
    rules.filter((rule) => rule.isEnabled),
  );

  let overrideType: ItemType | null = null;
  let overrideTypeRuleName: string | null = null;
  let assignListName: string | null = null;
  let assignListRuleName: string | null = null;
  const tags: string[] = [];
  const seenTags = new Set<string>();
  const matchedRules: RuleItem[] = [];

  for (const rule of orderedEnabled) {
    const matched =
      rule.matchField === 'Content'
        ? matchesContent(rawContent, rule.matchPattern)
        : matchesUrlDomain(url, rule.matchPattern);

    if (!matched) continue;

    matchedRules.push(rule);

    if (overrideType === null && rule.overrideType !== null) {
      overrideType = rule.overrideType;
      overrideTypeRuleName = rule.name;
    }

    if (assignListName === null && rule.assignListName && rule.assignListName.trim().length > 0) {
      assignListName = rule.assignListName.trim();
      assignListRuleName = rule.name;
    }

    if (rule.assignTagName && rule.assignTagName.trim().length > 0) {
      const normalizedTag = normalizeTagInput(rule.assignTagName);
      if (normalizedTag && !seenTags.has(normalizedTag)) {
        seenTags.add(normalizedTag);
        tags.push(normalizedTag);
      }
    }
  }

  return {
    overrideType,
    overrideTypeRuleName,
    assignListName,
    assignListRuleName,
    tags,
    matchedRules,
  };
}

export const matchFieldLabels: Record<MatchField, string> = {
  Content: 'Texto capturado',
  UrlDomain: 'Dominio de URL',
};

export const matchFieldOptions: readonly MatchField[] = ['Content', 'UrlDomain'];