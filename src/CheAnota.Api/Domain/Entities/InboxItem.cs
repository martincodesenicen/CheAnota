using CheAnota.Api.Domain.Enums;

namespace CheAnota.Api.Domain.Entities;

public sealed class InboxItem
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public string RawContent { get; set; } = string.Empty;
    public string? Url { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Summary { get; set; }

    public ItemType Type { get; set; } = ItemType.Note;
    public ItemStatus Status { get; set; } = ItemStatus.Pending;
    public ClassificationStatus ClassificationStatus { get; set; } = ClassificationStatus.Pending;

    public string? ListName { get; set; }
    public DateTime? DueDateUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }

    public ICollection<Tag> Tags { get; set; } = [];
    public ICollection<ReminderLog> ReminderLogs { get; set; } = [];
}