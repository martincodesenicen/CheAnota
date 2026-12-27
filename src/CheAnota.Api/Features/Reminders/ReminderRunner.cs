using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Inbox;
using CheAnota.Api.Integrations.Notifications;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace CheAnota.Api.Features.Reminders;

public sealed record ReminderRunResponse(
    string Channel,
    bool Configured,
    int UsersNotified,
    int ItemsNotified,
    int SkippedAlreadySent,
    int SkippedNoChannel,
    int FailedUsers);

public sealed class ReminderRunner(
    AppDbContext db,
    IOptions<NotificationOptions> notificationOptions,
    ITelegramBotSender telegramBotSender,
    INotificationSender notificationSender,
    TimeProvider timeProvider,
    ILogger<ReminderRunner> logger)
{
    private sealed record CandidateItem(
        Guid Id,
        Guid UserId,
        string UserEmail,
        string TimeZoneId,
        string Title,
        ItemType Type,
        string? ListName,
        DateTime? DueDateUtc);

    public async Task<ReminderRunResponse> RunAsync(CancellationToken cancellationToken)
    {
        var isTelegramMode = notificationOptions.Value.Provider.Equals(
            NotificationChannels.Telegram,
            StringComparison.OrdinalIgnoreCase);

        var channelName = isTelegramMode
            ? NotificationChannels.Telegram
            : notificationSender.ChannelName;

        var isConfigured = isTelegramMode
            ? telegramBotSender.CanSend
            : notificationSender.IsConfigured;

        if (!isConfigured)
        {
            logger.LogWarning("Daily reminders skipped because {Channel} sender is not configured", channelName);
            return new ReminderRunResponse(
                channelName,
                Configured: false,
                UsersNotified: 0,
                ItemsNotified: 0,
                SkippedAlreadySent: 0,
                SkippedNoChannel: 0,
                FailedUsers: 0);
        }

        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        // Cota superior de +2 días: cubre cualquier zona horaria del planeta (hasta UTC+14).
        var upperBoundUtc = nowUtc.AddDays(2);

        Dictionary<Guid, string> telegramChatIdsByUser = [];
        if (isTelegramMode)
        {
            telegramChatIdsByUser = await db.UserNotificationChannels
                .AsNoTracking()
                .Where(c => c.Channel == NotificationChannels.Telegram && c.IsEnabled)
                .ToDictionaryAsync(c => c.UserId, c => c.ExternalChatId, cancellationToken);
        }

        var candidates = await db.InboxItems
            .AsNoTracking()
            .Where(x => x.Status == ItemStatus.Pending
                        && x.DueDateUtc != null
                        && x.DueDateUtc < upperBoundUtc)
            .Select(x => new CandidateItem(
                x.Id,
                x.UserId,
                x.User.Email,
                x.User.TimeZoneId,
                x.Title,
                x.Type,
                x.ListName,
                x.DueDateUtc))
            .ToListAsync(cancellationToken);

        var usersNotified = 0;
        var itemsNotified = 0;
        var skippedAlreadySent = 0;
        var skippedNoChannel = 0;
        var failedUsers = 0;

        foreach (var userGroup in candidates.GroupBy(c => c.UserId))
        {
            string? targetTelegramChatId = null;
            if (isTelegramMode && !telegramChatIdsByUser.TryGetValue(userGroup.Key, out targetTelegramChatId))
            {
                skippedNoChannel++;
                continue;
            }

            var first = userGroup.First();
            var userTimeZone = InboxHelpers.ResolveUserTimeZone(first.TimeZoneId);
            var localNow = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, userTimeZone);
            var localDate = DateOnly.FromDateTime(localNow);

            var startOfTodayUtc = ConvertLocalMidnightToUtc(localDate, userTimeZone);
            var startOfTomorrowUtc = ConvertLocalMidnightToUtc(localDate.AddDays(1), userTimeZone);

            var dueForUser = userGroup
                .Where(c => c.DueDateUtc.HasValue && c.DueDateUtc.Value < startOfTomorrowUtc)
                .OrderBy(c => c.DueDateUtc!.Value)
                .ThenBy(c => c.Title, StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (dueForUser.Count == 0)
            {
                continue;
            }

            var dueItemIds = dueForUser.Select(c => c.Id).ToList();

            var alreadySentIds = (await db.ReminderLogs
                .AsNoTracking()
                .Where(l => dueItemIds.Contains(l.InboxItemId) && l.ReminderDate == localDate)
                .Select(l => l.InboxItemId)
                .ToListAsync(cancellationToken))
                .ToHashSet();

            var unsent = dueForUser
                .Where(c => !alreadySentIds.Contains(c.Id))
                .ToList();

            skippedAlreadySent += dueForUser.Count - unsent.Count;

            if (unsent.Count == 0)
            {
                continue;
            }

            // 1) Reclamar primero en PostgreSQL (índice único InboxItemId + ReminderDate).
            var claimedLogs = unsent.Select(c => new ReminderLog
            {
                Id = Guid.NewGuid(),
                UserId = userGroup.Key,
                InboxItemId = c.Id,
                ReminderDate = localDate,
                Channel = channelName,
                SentAtUtc = nowUtc
            }).ToList();

            db.ReminderLogs.AddRange(claimedLogs);

            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex) when (
                ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                logger.LogInformation(
                    "Skipped reminder batch for user {UserId} on {ReminderDate}: already claimed by concurrent run",
                    userGroup.Key,
                    localDate);
                db.ChangeTracker.Clear();
                skippedAlreadySent += unsent.Count;
                continue;
            }

            // 2) Armar resumen y enviar al canal externo.
            var overdue = unsent
                .Where(c => c.DueDateUtc!.Value < startOfTodayUtc)
                .Select(c => ToSummary(c, userTimeZone))
                .ToList();

            var dueToday = unsent
                .Where(c => c.DueDateUtc!.Value >= startOfTodayUtc)
                .Select(c => ToSummary(c, userTimeZone))
                .ToList();

            var notification = new ReminderNotification(
                userGroup.Key,
                first.UserEmail,
                localDate,
                userTimeZone.Id,
                overdue,
                dueToday);

            var succeeded = false;
            var disableChannel = false;

            try
            {
                if (isTelegramMode)
                {
                    var text = ReminderMessageFormatter.Format(notification, ReminderMessageFormatter.TelegramMaxLength);
                    var telegramResult = await telegramBotSender.SendMessageAsync(
                        targetTelegramChatId!,
                        text,
                        cancellationToken);

                    succeeded = telegramResult.IsSuccess;
                    disableChannel = telegramResult.Status is TelegramSendStatus.Blocked
                        or TelegramSendStatus.PermanentError;
                }
                else
                {
                    var sendResult = await notificationSender.SendAsync(notification, cancellationToken);
                    succeeded = sendResult.Succeeded;
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Unexpected error sending reminders for user {UserId}", userGroup.Key);
                succeeded = false;
            }

            // 3) Si falló el envío, liberamos los ReminderLogs para que un reintento pueda enviarlos.
            if (!succeeded)
            {
                db.ReminderLogs.RemoveRange(claimedLogs);
                await db.SaveChangesAsync(CancellationToken.None);

                if (disableChannel)
                {
                    await db.UserNotificationChannels
                        .Where(c => c.UserId == userGroup.Key && c.Channel == NotificationChannels.Telegram)
                        .ExecuteUpdateAsync(
                            s => s
                                .SetProperty(c => c.IsEnabled, false)
                                .SetProperty(c => c.UpdatedAtUtc, nowUtc),
                            CancellationToken.None);

                    logger.LogWarning(
                        "Disabled Telegram channel for user {UserId} after permanent delivery error",
                        userGroup.Key);
                    skippedNoChannel++;
                }
                else
                {
                    failedUsers++;
                }

                db.ChangeTracker.Clear();
                continue;
            }

            db.ChangeTracker.Clear();
            usersNotified++;
            itemsNotified += unsent.Count;

            logger.LogInformation(
                "Sent {ItemCount} reminder(s) ({OverdueCount} overdue, {DueTodayCount} due today) to user {UserId} via {Channel}",
                unsent.Count,
                overdue.Count,
                dueToday.Count,
                userGroup.Key,
                channelName);

            // Margen de cortesía respecto del límite global de Telegram (~30 msg/s).
            if (isTelegramMode)
            {
                await Task.Delay(50, CancellationToken.None);
            }
        }

        return new ReminderRunResponse(
            channelName,
            Configured: true,
            UsersNotified: usersNotified,
            ItemsNotified: itemsNotified,
            SkippedAlreadySent: skippedAlreadySent,
            SkippedNoChannel: skippedNoChannel,
            FailedUsers: failedUsers);
    }

    private static DateTime ConvertLocalMidnightToUtc(DateOnly date, TimeZoneInfo timeZone)
    {
        var localMidnight = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var safeLocal = timeZone.IsInvalidTime(localMidnight)
            ? localMidnight.AddHours(1)
            : localMidnight;

        return TimeZoneInfo.ConvertTimeToUtc(safeLocal, timeZone);
    }

    private static ReminderItemSummary ToSummary(CandidateItem item, TimeZoneInfo userTimeZone)
    {
        var utc = DateTime.SpecifyKind(item.DueDateUtc!.Value, DateTimeKind.Utc);
        var localDue = TimeZoneInfo.ConvertTimeFromUtc(utc, userTimeZone);
        return new ReminderItemSummary(item.Id, item.Title, item.Type, item.ListName, localDue);
    }
}