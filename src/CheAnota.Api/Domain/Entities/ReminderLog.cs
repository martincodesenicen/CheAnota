namespace CheAnota.Api.Domain.Entities;

public sealed class ReminderLog
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public Guid InboxItemId { get; set; }
    public InboxItem InboxItem { get; set; } = null!;

    public DateOnly ReminderDate { get; set; }
    public string Channel { get; set; } = string.Empty;
    public DateTime SentAtUtc { get; set; }
}