using CheAnota.Api.Domain.Enums;

namespace CheAnota.Api.Domain.Entities;

public sealed class Rule
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = string.Empty;
    public int Priority { get; set; }
    public bool IsEnabled { get; set; } = true;

    public MatchField MatchField { get; set; } = MatchField.Content;
    public string MatchPattern { get; set; } = string.Empty;

    public ItemType? OverrideType { get; set; }
    public string? AssignTagName { get; set; }
    public string? AssignListName { get; set; }

    public DateTime CreatedAtUtc { get; set; }
}