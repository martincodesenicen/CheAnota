using CheAnota.Api.Domain.Enums;

namespace CheAnota.Api.Domain.Entities;

public sealed class User
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; } = UserRole.User;
    public string TimeZoneId { get; set; } = "America/Argentina/Buenos_Aires";
    public DateTime CreatedAtUtc { get; set; }

    public ICollection<InboxItem> InboxItems { get; set; } = [];
    public ICollection<Tag> Tags { get; set; } = [];
    public ICollection<Rule> Rules { get; set; } = [];
    public ICollection<ReminderLog> ReminderLogs { get; set; } = [];
	public ICollection<UserNotificationChannel> NotificationChannels { get; set; } = [];
    public ICollection<TelegramLinkToken> TelegramLinkTokens { get; set; } = [];
}