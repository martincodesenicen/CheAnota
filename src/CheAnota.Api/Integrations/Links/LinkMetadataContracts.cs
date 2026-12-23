using System.ComponentModel.DataAnnotations;

namespace CheAnota.Api.Integrations.Links;

public sealed class LinkMetadataOptions
{
    public const string SectionName = "LinkMetadata";

    public bool Enabled { get; init; } = true;

    [Range(1, 15)]
    public int TimeoutSeconds { get; init; } = 4;

    [Range(4096, 262_144)]
    public int MaxBytes { get; init; } = 65_536;

    [Range(0, 5)]
    public int MaxRedirects { get; init; } = 3;
}

public sealed record LinkMetadata(
    string? Title,
    string? Description);

public sealed class SsrfBlockedException(string message) : Exception(message);

public interface ILinkMetadataFetcher
{
    Task<LinkMetadata?> FetchAsync(string url, CancellationToken cancellationToken);
}