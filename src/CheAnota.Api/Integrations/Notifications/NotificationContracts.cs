using System.Text;
using CheAnota.Api.Domain.Enums;

namespace CheAnota.Api.Integrations.Notifications;

public static class NotificationChannels
{
    public const string Discord = "discord";
    public const string Telegram = "telegram";
}

public sealed class NotificationOptions
{
    public const string SectionName = "Notifications";

    public string Provider { get; init; } = "Discord";
    public string DiscordWebhookUrl { get; init; } = string.Empty;
    public string TelegramBotToken { get; init; } = string.Empty;
    public string TelegramBotUsername { get; init; } = string.Empty;
    public string TelegramWebhookSecret { get; init; } = string.Empty;
}

public enum TelegramSendStatus
{
    Ok,
    NotConfigured,
    Blocked,
    RateLimited,
    PermanentError,
    TransientError
}

public sealed record TelegramSendResult(
    TelegramSendStatus Status,
    string? ErrorDetail = null)
{
    public bool IsSuccess => Status == TelegramSendStatus.Ok;
}

public sealed record ReminderItemSummary(
    Guid Id,
    string Title,
    ItemType Type,
    string? ListName,
    DateTime DueLocalTime);

public sealed record ReminderNotification(
    Guid UserId,
    string UserEmail,
    DateOnly LocalDate,
    string TimeZoneId,
    IReadOnlyList<ReminderItemSummary> Overdue,
    IReadOnlyList<ReminderItemSummary> DueToday);

public sealed record NotificationSendResult(
    bool Succeeded,
    string? ErrorMessage = null);

public interface INotificationSender
{
    string ChannelName { get; }
    bool IsConfigured { get; }
    Task<NotificationSendResult> SendAsync(ReminderNotification notification, CancellationToken cancellationToken);
}

public interface ITelegramBotSender
{
    bool CanSend { get; }
    bool IsLinkingConfigured { get; }
    string? BotUsername { get; }
    Task<TelegramSendResult> SendMessageAsync(
        string chatId,
        string text,
        CancellationToken cancellationToken);
}

public static class ReminderMessageFormatter
{
    public const int DiscordMaxLength = 2000;
    public const int TelegramMaxLength = 4096;
    private const int MaxTitleDisplayLength = 120;

    public static string Format(ReminderNotification notification, int maxLength)
    {
        var sb = new StringBuilder();
        sb.AppendLine($"CheAnota — Recordatorios ({notification.LocalDate:dd/MM/yyyy})");

        var lines = new List<string>();
        if (notification.Overdue.Count > 0)
        {
            lines.Add($"\nVencidas ({notification.Overdue.Count})");
            lines.AddRange(notification.Overdue.Select(item => FormatLine(item, includeDate: true)));
        }

        if (notification.DueToday.Count > 0)
        {
            lines.Add($"\nVencen hoy ({notification.DueToday.Count})");
            lines.AddRange(notification.DueToday.Select(item => FormatLine(item, includeDate: false)));
        }

        var remaining = lines.Count;
        var displayedItems = 0;
        var totalItems = notification.Overdue.Count + notification.DueToday.Count;

        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var isHeader = line.StartsWith('\n');
            var reserveForTruncation = i < lines.Count - 1 ? 24 : 0;

            if (sb.Length + line.Length + Environment.NewLine.Length + reserveForTruncation > maxLength)
            {
                var omitted = Math.Max(1, totalItems - displayedItems);
                var suffix = $"... (+{omitted} más)";
                if (sb.Length + suffix.Length <= maxLength)
                {
                    sb.Append(suffix);
                }
                break;
            }

            sb.AppendLine(line);
            remaining--;
            if (!isHeader)
            {
                displayedItems++;
            }
        }

        var result = sb.ToString().TrimEnd();
        return result.Length <= maxLength
            ? result
            : result[..maxLength];
    }

    private static string FormatLine(ReminderItemSummary item, bool includeDate)
    {
        var title = item.Title.Trim();
        if (title.Length > MaxTitleDisplayLength)
        {
            title = string.Concat(title.AsSpan(0, MaxTitleDisplayLength - 3).TrimEnd(), "...");
        }

        var when = includeDate
            ? $"venció {item.DueLocalTime:dd/MM HH:mm}"
            : $"{item.DueLocalTime:HH:mm}";

        var listSuffix = string.IsNullOrWhiteSpace(item.ListName)
            ? string.Empty
            : $" [{item.ListName.Trim()}]";

        return $"- [{item.Type}] {title} ({when}){listSuffix}";
    }
}