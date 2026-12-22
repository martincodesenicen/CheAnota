using System.Net.Http.Json;
using Microsoft.Extensions.Options;

namespace CheAnota.Api.Integrations.Notifications;

public sealed class DiscordNotificationSender(
    HttpClient httpClient,
    IOptions<NotificationOptions> options,
    ILogger<DiscordNotificationSender> logger) : INotificationSender
{
    public string ChannelName => "discord";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(options.Value.DiscordWebhookUrl);

    public async Task<NotificationSendResult> SendAsync(
        ReminderNotification notification,
        CancellationToken cancellationToken)
    {
        var webhookUrl = options.Value.DiscordWebhookUrl;
        var text = ReminderMessageFormatter.Format(notification, ReminderMessageFormatter.DiscordMaxLength);

        // allowed_mentions vacío evita menciones accidentales (@everyone/@here) si aparecen en un título.
        var payload = new
        {
            content = text,
            allowed_mentions = new { parse = Array.Empty<string>() }
        };

        try
        {
            using var response = await httpClient.PostAsJsonAsync(webhookUrl, payload, cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                return new NotificationSendResult(true);
            }

            logger.LogWarning("Discord webhook returned HTTP {StatusCode}", (int)response.StatusCode);
            return new NotificationSendResult(false, $"Discord HTTP {(int)response.StatusCode}");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            // No logueamos la excepción completa porque puede contener la URL secreta del webhook.
            logger.LogWarning("Discord webhook request failed ({ErrorType})", ex.GetType().Name);
            return new NotificationSendResult(false, ex.GetType().Name);
        }
    }
}

public sealed class TelegramNotificationSender(
    HttpClient httpClient,
    IOptions<NotificationOptions> options,
    ILogger<TelegramNotificationSender> logger) : INotificationSender
{
    public string ChannelName => "telegram";
    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(options.Value.TelegramBotToken)
        && !string.IsNullOrWhiteSpace(options.Value.TelegramChatId);

    public async Task<NotificationSendResult> SendAsync(
        ReminderNotification notification,
        CancellationToken cancellationToken)
    {
        var endpoint = $"https://api.telegram.org/bot{options.Value.TelegramBotToken}/sendMessage";
        var text = ReminderMessageFormatter.Format(notification, ReminderMessageFormatter.TelegramMaxLength);

        var payload = new
        {
            chat_id = options.Value.TelegramChatId,
            text,
            disable_web_page_preview = true
        };

        try
        {
            using var response = await httpClient.PostAsJsonAsync(endpoint, payload, cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                return new NotificationSendResult(true);
            }

            logger.LogWarning("Telegram sendMessage returned HTTP {StatusCode}", (int)response.StatusCode);
            return new NotificationSendResult(false, $"Telegram HTTP {(int)response.StatusCode}");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            // No logueamos la excepción completa para no filtrar el BotToken incluido en la URL.
            logger.LogWarning("Telegram sendMessage request failed ({ErrorType})", ex.GetType().Name);
            return new NotificationSendResult(false, ex.GetType().Name);
        }
    }
}

public sealed class DisabledNotificationSender(
    ILogger<DisabledNotificationSender> logger) : INotificationSender
{
    public string ChannelName => "disabled";
    public bool IsConfigured => false;

    public Task<NotificationSendResult> SendAsync(
        ReminderNotification notification,
        CancellationToken cancellationToken)
    {
        logger.LogWarning("Notification sender is not configured; skipping reminder dispatch");
        return Task.FromResult(new NotificationSendResult(false, "Notification sender not configured"));
    }
}