using System.Net;
using System.Text.RegularExpressions;

namespace CheAnota.Api.Integrations.Links;

public static partial class HtmlMetadataParser
{
    private const int MaxTitleLength = 200;
    private const int MaxDescriptionLength = 500;

    [GeneratedRegex(
        @"<title\b[^>]*>(?<content>.*?)</title>",
        RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 200)]
    private static partial Regex TitleRegex();

    [GeneratedRegex(
        @"<meta\b[^>]*>",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 200)]
    private static partial Regex MetaTagRegex();

    [GeneratedRegex(
        @"\b(?<attr>name|property|content)\s*=\s*(?:""(?<val>[^""]*)""|'(?<val>[^']*)'|(?<val>[^\s>]+))",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 200)]
    private static partial Regex MetaAttributeRegex();

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex WhitespaceRegex();

    public static LinkMetadata? Parse(string html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return null;
        }

        try
        {
            string? htmlTitle = null;
            var titleMatch = TitleRegex().Match(html);
            if (titleMatch.Success)
            {
                htmlTitle = CleanText(titleMatch.Groups["content"].Value, MaxTitleLength);
            }

            string? ogTitle = null;
            string? twitterTitle = null;
            string? ogDescription = null;
            string? metaDescription = null;
            string? twitterDescription = null;

            foreach (Match metaMatch in MetaTagRegex().Matches(html))
            {
                string? key = null;
                string? value = null;

                foreach (Match attrMatch in MetaAttributeRegex().Matches(metaMatch.Value))
                {
                    var attrName = attrMatch.Groups["attr"].Value;
                    var attrValue = attrMatch.Groups["val"].Value;

                    if (attrName.Equals("content", StringComparison.OrdinalIgnoreCase))
                    {
                        value = attrValue;
                    }
                    else if (key is null)
                    {
                        key = attrValue.Trim().ToLowerInvariant();
                    }
                }

                if (key is null || string.IsNullOrWhiteSpace(value))
                {
                    continue;
                }

                switch (key)
                {
                    case "og:title":
                        ogTitle ??= CleanText(value, MaxTitleLength);
                        break;
                    case "twitter:title":
                        twitterTitle ??= CleanText(value, MaxTitleLength);
                        break;
                    case "og:description":
                        ogDescription ??= CleanText(value, MaxDescriptionLength);
                        break;
                    case "description":
                        metaDescription ??= CleanText(value, MaxDescriptionLength);
                        break;
                    case "twitter:description":
                        twitterDescription ??= CleanText(value, MaxDescriptionLength);
                        break;
                }
            }

            var resolvedTitle = ogTitle ?? htmlTitle ?? twitterTitle;
            var resolvedDescription = ogDescription ?? metaDescription ?? twitterDescription;

            if (resolvedTitle is null && resolvedDescription is null)
            {
                return null;
            }

            return new LinkMetadata(resolvedTitle, resolvedDescription);
        }
        catch (RegexMatchTimeoutException)
        {
            return null;
        }
    }

    private static string? CleanText(string? raw, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var decoded = WebUtility.HtmlDecode(raw);
        var collapsed = WhitespaceRegex().Replace(decoded, " ").Trim();

        if (collapsed.Length == 0)
        {
            return null;
        }

        return collapsed.Length <= maxLength
            ? collapsed
            : string.Concat(collapsed.AsSpan(0, maxLength - 3).TrimEnd(), "...");
    }
}