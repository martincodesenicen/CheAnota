using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Options;

namespace CheAnota.Api.Integrations.Notifications;

public sealed class DiscordNotificationSender(
    HttpClient httpClient,
    IOptions<NotificationOptions> options,
    ILogger<DiscordNotificationSender> logger) : INotificationSender
{
    public string ChannelName => NotificationChannels.Discord;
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

public sealed class TelegramBotSender(
    HttpClient httpClient,
    IOptions<NotificationOptions> options,
    ILogger<TelegramBotSender> logger) : ITelegramBotSender
{
    public bool CanSend => !string.IsNullOrWhiteSpace(options.Value.TelegramBotToken);

    public string? BotUsername =>
        string.IsNullOrWhiteSpace(options.Value.TelegramBotUsername)
            ? null
            : options.Value.TelegramBotUsername.Trim().TrimStart('@');

    public bool IsLinkingConfigured =>
        CanSend
        && !string.IsNullOrWhiteSpace(BotUsername)
        && !string.IsNullOrWhiteSpace(options.Value.TelegramWebhookSecret);

    public async Task<TelegramSendResult> SendMessageAsync(
        string chatId,
        string text,
        CancellationToken cancellationToken)
    {
        if (!CanSend)
        {
            return new TelegramSendResult(
                TelegramSendStatus.NotConfigured,
                "TelegramBotToken no está configurado.");
        }

        var endpoint = $"https://api.telegram.org/bot{options.Value.TelegramBotToken}/sendMessage";
        var safeText = text.Length > ReminderMessageFormatter.TelegramMaxLength
            ? text[..ReminderMessageFormatter.TelegramMaxLength]
            : text;

        var payload = new
        {
            chat_id = chatId,
            text = safeText,
            disable_web_page_preview = true
        };

        try
        {
            using var response = await httpClient.PostAsJsonAsync(endpoint, payload, cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                return new TelegramSendResult(TelegramSendStatus.Ok);
            }

            if (response.StatusCode == HttpStatusCode.Forbidden)
            {
                logger.LogWarning("Telegram sendMessage returned HTTP 403 (bot blocked or chat closed)");
                return new TelegramSendResult(
                    TelegramSendStatus.Blocked,
                    "El usuario bloqueó el bot o eliminó el chat.");
            }

            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                logger.LogWarning("Telegram sendMessage returned HTTP 429 (rate limited)");
                return new TelegramSendResult(
                    TelegramSendStatus.RateLimited,
                    "Telegram alcanzó el límite temporal de envíos.");
            }

            if (response.StatusCode == HttpStatusCode.BadRequest)
            {
                logger.LogWarning("Telegram sendMessage returned HTTP 400");
                return new TelegramSendResult(
                    TelegramSendStatus.PermanentError,
                    "Chat de Telegram inválido o no encontrado.");
            }

            logger.LogWarning("Telegram sendMessage returned HTTP {StatusCode}", (int)response.StatusCode);
            return new TelegramSendResult(
                TelegramSendStatus.TransientError,
                $"Telegram HTTP {(int)response.StatusCode}");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            if (cancellationToken.IsCancellationRequested)
            {
                throw;
            }

            // No logueamos la excepción completa para no filtrar el BotToken incluido en la URL.
            logger.LogWarning("Telegram sendMessage request failed ({ErrorType})", ex.GetType().Name);
            return new TelegramSendResult(
                TelegramSendStatus.TransientError,
                ex.GetType().Name);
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