using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Tags;

namespace CheAnota.Api.Features.Rules;

public sealed record RuleEvaluationResult(
    ItemType? OverrideType,
    string? AssignListName,
    IReadOnlyList<string> Tags,
    IReadOnlyList<Guid> MatchedRuleIds)
{
    public bool HasMatches => MatchedRuleIds.Count > 0;
}

public static class RulesEngine
{
    public static RuleEvaluationResult Evaluate(
        IEnumerable<Rule> rules,
        string rawContent,
        string? url)
    {
        var orderedRules = rules
            .Where(r => r.IsEnabled)
            .OrderByDescending(r => r.Priority)
            .ThenBy(r => r.CreatedAtUtc)
            .ThenBy(r => r.Id);

        ItemType? overrideType = null;
        string? assignListName = null;
        var tags = new List<string>();
        var seenTags = new HashSet<string>(StringComparer.Ordinal);
        var matchedRuleIds = new List<Guid>();

        foreach (var rule in orderedRules)
        {
            var matched = rule.MatchField switch
            {
                MatchField.Content => MatchesContent(rawContent, rule.MatchPattern),
                MatchField.UrlDomain => MatchesUrlDomain(url, rule.MatchPattern),
                _ => false
            };

            if (!matched)
            {
                continue;
            }

            matchedRuleIds.Add(rule.Id);

            // Para tipo y lista gana la primera regla coincidente (mayor prioridad).
            if (overrideType is null && rule.OverrideType.HasValue)
            {
                overrideType = rule.OverrideType.Value;
            }

            if (assignListName is null && !string.IsNullOrWhiteSpace(rule.AssignListName))
            {
                assignListName = rule.AssignListName.Trim();
            }

            // Las etiquetas se acumulan de todas las reglas coincidentes, normalizadas y sin duplicados.
            if (!string.IsNullOrWhiteSpace(rule.AssignTagName))
            {
                var normalizedTag = TagHelpers.NormalizeName(rule.AssignTagName);
                if (!string.IsNullOrEmpty(normalizedTag) && seenTags.Add(normalizedTag))
                {
                    tags.Add(normalizedTag);
                }
            }
        }

        return new RuleEvaluationResult(overrideType, assignListName, tags, matchedRuleIds);
    }

    public static IReadOnlyList<string> SplitTerms(string pattern) =>
        pattern.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public static string NormalizePattern(MatchField matchField, string rawPattern)
    {
        var terms = SplitTerms(rawPattern);

        if (matchField != MatchField.UrlDomain)
        {
            return string.Join(", ", terms);
        }

        var normalizedDomains = terms
            .Select(NormalizeDomainPattern)
            .Where(d => !string.IsNullOrEmpty(d))
            .Distinct(StringComparer.OrdinalIgnoreCase);

        return string.Join(", ", normalizedDomains);
    }

    public static string NormalizeDomainPattern(string term)
    {
        var trimmed = term.Trim();
        if (trimmed.Length == 0)
        {
            return string.Empty;
        }

        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var absoluteUri)
            && absoluteUri.Scheme is "http" or "https")
        {
            return StripWwwPrefix(absoluteUri.Host);
        }

        if (!trimmed.Contains("://", StringComparison.Ordinal)
            && Uri.TryCreate($"https://{trimmed}", UriKind.Absolute, out var prefixedUri)
            && !string.IsNullOrWhiteSpace(prefixedUri.Host))
        {
            return StripWwwPrefix(prefixedUri.Host);
        }

        return StripWwwPrefix(trimmed);
    }

    private static bool MatchesContent(string rawContent, string pattern)
    {
        if (string.IsNullOrWhiteSpace(rawContent))
        {
            return false;
        }

        foreach (var term in SplitTerms(pattern))
        {
            if (rawContent.Contains(term, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    private static bool MatchesUrlDomain(string? url, string pattern)
    {
        if (string.IsNullOrWhiteSpace(url)
            || !Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)
            || uri.Scheme is not ("http" or "https"))
        {
            return false;
        }

        var host = StripWwwPrefix(uri.Host);
        if (string.IsNullOrEmpty(host))
        {
            return false;
        }

        foreach (var rawTerm in SplitTerms(pattern))
        {
            var domain = NormalizeDomainPattern(rawTerm);
            if (string.IsNullOrEmpty(domain))
            {
                continue;
            }

            if (host.Equals(domain, StringComparison.OrdinalIgnoreCase)
                || host.EndsWith($".{domain}", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    private static string StripWwwPrefix(string host)
    {
        var normalized = host.Trim().Trim('.').ToLowerInvariant();
        return normalized.StartsWith("www.", StringComparison.Ordinal)
            ? normalized[4..]
            : normalized;
    }
}