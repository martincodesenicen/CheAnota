using System.ComponentModel.DataAnnotations;

namespace CheAnota.Api.Integrations.Ai;

public sealed class AiOptions
{
    public const string SectionName = "Ai";

    public string ApiKey { get; init; } = string.Empty;

    [Required, MinLength(1)]
    public string Model { get; init; } = "gemini-3.5-flash-lite";

    [Range(1, 30)]
    public int TimeoutSeconds { get; init; } = 8;
}