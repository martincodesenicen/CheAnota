using System.Text.RegularExpressions;

namespace CheAnota.Api.Features.Inbox;

public static partial class InboxHelpers
{
    private const int FallbackTitleMaxLength = 80;

    [GeneratedRegex(@"https?://\S+", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex HttpUrlRegex();

    public static bool IsValidHttpUrl(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        return Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri)
               && uri.Scheme is "http" or "https"
               && !string.IsNullOrWhiteSpace(uri.Host);
    }

    public static string? ExtractFirstHttpUrl(string text)
    {
        var match = HttpUrlRegex().Match(text);
        if (!match.Success)
        {
            return null;
        }

        var candidate = match.Value.TrimEnd('.', ',', ';', ':', ')', ']', '>', '"', '\'');
        return candidate.Length <= 2048 && IsValidHttpUrl(candidate)
            ? candidate
            : null;
    }

    public static string BuildInitialTitle(string rawContent, string? url)
    {
        var firstLine = rawContent
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .FirstOrDefault();

        var source = !string.IsNullOrWhiteSpace(firstLine)
            ? firstLine
            : url ?? "Sin título";

        if (source.Length <= FallbackTitleMaxLength)
        {
            return source;
        }

        return string.Concat(source.AsSpan(0, FallbackTitleMaxLength - 3).TrimEnd(), "...");
    }

    /// <summary>
    /// Escapa \, % y _ para que una búsqueda como "100%" o "foo_bar" sea literal en ILIKE.
    /// </summary>
    public static string EscapeLikePattern(string input) =>
        input
            .Replace(@"\", @"\\", StringComparison.Ordinal)
            .Replace("%", @"\%", StringComparison.Ordinal)
            .Replace("_", @"\_", StringComparison.Ordinal);

    public static TimeZoneInfo ResolveUserTimeZone(string timeZoneId)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return TimeZoneInfo.Utc;
        }
    }
}