using CheAnota.Api.Integrations.Notifications;

namespace CheAnota.Api.Domain.Entities;

public sealed class UserNotificationChannel
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public string Channel { get; set; } = NotificationChannels.Telegram;
    public string ExternalChatId { get; set; } = string.Empty;
    public string? ExternalUsername { get; set; }
    public bool IsEnabled { get; set; } = true;
    public DateTime LinkedAtUtc { get; set; }
    public DateTime? LastTestSentAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}