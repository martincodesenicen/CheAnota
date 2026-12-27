using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Integrations.Notifications;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CheAnota.Api.Features.Notifications;

public sealed record TelegramStatusResponse(
    bool BotConfigured,
    string? BotUsername,
    bool Linked,
    bool IsEnabled,
    string? ExternalUsername,
    DateTime? LinkedAtUtc,
    DateTime? LastTestSentAtUtc,
    bool HasPendingLink,
    DateTime? PendingLinkExpiresAtUtc);

public sealed record TelegramLinkResponse(
    string DeepLink,
    DateTime ExpiresAtUtc);

public sealed record TelegramTestResponse(
    DateTime SentAtUtc,
    string Message);

public static class TelegramNotificationEndpoints
{
    private static readonly TimeSpan LinkTokenTtl = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan TestSendCooldown = TimeSpan.FromSeconds(60);

    public static IEndpointRouteBuilder MapTelegramNotificationEndpoints(this IEndpointRouteBuilder app)
    {
        var userGroup = app.MapGroup("/api/notifications/telegram")
            .WithTags("Notifications")
            .RequireAuthorization();

        userGroup.MapGet("/", GetStatusAsync)
            .WithName("GetTelegramStatus")
            .Produces<TelegramStatusResponse>(StatusCodes.Status200OK);

        userGroup.MapPost("/link", CreateLinkAsync)
            .WithName("CreateTelegramLink")
            .Produces<TelegramLinkResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        userGroup.MapPost("/test", SendTestAsync)
            .WithName("SendTelegramTest")
            .Produces<TelegramTestResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status429TooManyRequests)
            .ProducesProblem(StatusCodes.Status502BadGateway)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        userGroup.MapDelete("/", UnlinkAsync)
            .WithName("UnlinkTelegram")
            .Produces(StatusCodes.Status204NoContent);

        // Anónimo a propósito: lo invoca Telegram. Protegido por X-Telegram-Bot-Api-Secret-Token.
        app.MapPost("/api/integrations/telegram/webhook", HandleWebhookAsync)
            .WithTags("Notifications")
            .WithName("TelegramWebhook")
            .AllowAnonymous();

        return app;
    }

    private static async Task<IResult> GetStatusAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        ITelegramBotSender telegram,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();
        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;

        var channel = await db.UserNotificationChannels
            .AsNoTracking()
            .FirstOrDefaultAsync(
                x => x.UserId == userId && x.Channel == NotificationChannels.Telegram,
                ct);

        var pendingExpiry = await db.TelegramLinkTokens
            .AsNoTracking()
            .Where(x => x.UserId == userId && x.UsedAtUtc == null && x.ExpiresAtUtc > nowUtc)
            .OrderByDescending(x => x.ExpiresAtUtc)
            .Select(x => (DateTime?)x.ExpiresAtUtc)
            .FirstOrDefaultAsync(ct);

        return Results.Ok(new TelegramStatusResponse(
            BotConfigured: telegram.IsLinkingConfigured,
            BotUsername: telegram.BotUsername,
            Linked: channel is not null,
            IsEnabled: channel?.IsEnabled ?? false,
            ExternalUsername: channel?.ExternalUsername,
            LinkedAtUtc: channel?.LinkedAtUtc,
            LastTestSentAtUtc: channel?.LastTestSentAtUtc,
            HasPendingLink: pendingExpiry.HasValue,
            PendingLinkExpiresAtUtc: pendingExpiry));
    }

    private static async Task<IResult> CreateLinkAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        ITelegramBotSender telegram,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        if (!telegram.IsLinkingConfigured || string.IsNullOrWhiteSpace(telegram.BotUsername))
        {
            return Results.Problem(
                title: "Telegram no está configurado en el servidor.",
                detail: "Faltan TelegramBotToken, TelegramBotUsername o TelegramWebhookSecret.",
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;

        // Invalida tokens previos pendientes de este usuario.
        await db.TelegramLinkTokens
            .Where(x => x.UserId == userId && x.UsedAtUtc == null)
            .ExecuteDeleteAsync(ct);

        // 32 bytes en Base64Url = 43 chars dentro de [A-Za-z0-9_-] (máx. 64 en Telegram).
        var rawToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var expiresAtUtc = nowUtc.Add(LinkTokenTtl);

        db.TelegramLinkTokens.Add(new TelegramLinkToken
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            TokenHash = ComputeSha256Hex(rawToken),
            ExpiresAtUtc = expiresAtUtc,
            CreatedAtUtc = nowUtc
        });

        await db.SaveChangesAsync(ct);

        var deepLink = $"https://t.me/{telegram.BotUsername}?start={rawToken}";
        return Results.Ok(new TelegramLinkResponse(deepLink, expiresAtUtc));
    }

    private static async Task<IResult> SendTestAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        ITelegramBotSender telegram,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        if (!telegram.CanSend)
        {
            return Results.Problem(
                title: "Telegram no está configurado en el servidor.",
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        var channel = await db.UserNotificationChannels
            .FirstOrDefaultAsync(
                x => x.UserId == userId && x.Channel == NotificationChannels.Telegram,
                ct);

        if (channel is null)
        {
            return Results.Problem(
                title: "No tenés un chat de Telegram vinculado.",
                detail: "Vinculá tu cuenta antes de enviar una notificación de prueba.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        if (channel.LastTestSentAtUtc.HasValue)
        {
            var elapsed = nowUtc - channel.LastTestSentAtUtc.Value;
            if (elapsed < TestSendCooldown)
            {
                var remaining = Math.Max(1, (int)Math.Ceiling((TestSendCooldown - elapsed).TotalSeconds));
                return Results.Problem(
                    title: "Esperá un momento antes de volver a probar.",
                    detail: $"Podés enviar otra prueba en {remaining} segundos.",
                    statusCode: StatusCodes.Status429TooManyRequests);
            }
        }

        var pendingCount = await db.InboxItems
            .AsNoTracking()
            .CountAsync(x => x.UserId == userId && x.Status == ItemStatus.Pending, ct);

        var message = pendingCount == 0
            ? "CheAnota: tu conexión con Telegram funciona correctamente. No tenés ítems pendientes."
            : $"CheAnota: tu conexión con Telegram funciona correctamente. Tenés {pendingCount} {(pendingCount == 1 ? "ítem pendiente" : "ítems pendientes")} en tu inbox.";

        var result = await telegram.SendMessageAsync(channel.ExternalChatId, message, ct);

        if (!result.IsSuccess)
        {
            if (result.Status is TelegramSendStatus.Blocked or TelegramSendStatus.PermanentError)
            {
                channel.IsEnabled = false;
                channel.UpdatedAtUtc = nowUtc;
                await db.SaveChangesAsync(ct);

                return Results.Problem(
                    title: result.Status == TelegramSendStatus.Blocked
                        ? "El bot está bloqueado en Telegram."
                        : "El chat de Telegram dejó de ser válido.",
                    detail: "Desbloqueá el bot en Telegram y volvé a vincular tu cuenta.",
                    statusCode: StatusCodes.Status409Conflict);
            }

            if (result.Status == TelegramSendStatus.RateLimited)
            {
                return Results.Problem(
                    title: "Telegram limitó temporalmente los envíos.",
                    detail: "Reintentá en unos segundos.",
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            return Results.Problem(
                title: "No se pudo enviar la notificación de prueba.",
                detail: result.ErrorDetail,
                statusCode: StatusCodes.Status502BadGateway);
        }

        channel.IsEnabled = true;
        channel.LastTestSentAtUtc = nowUtc;
        channel.UpdatedAtUtc = nowUtc;
        await db.SaveChangesAsync(ct);

        return Results.Ok(new TelegramTestResponse(nowUtc, "Notificación de prueba enviada."));
    }

    private static async Task<IResult> UnlinkAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        await db.UserNotificationChannels
            .Where(x => x.UserId == userId && x.Channel == NotificationChannels.Telegram)
            .ExecuteDeleteAsync(ct);

        await db.TelegramLinkTokens
            .Where(x => x.UserId == userId)
            .ExecuteDeleteAsync(ct);

        return Results.NoContent();
    }

    private static async Task<IResult> HandleWebhookAsync(
        HttpRequest request,
        AppDbContext db,
        ITelegramBotSender telegram,
        IOptions<NotificationOptions> options,
        TimeProvider timeProvider,
        ILoggerFactory loggerFactory,
        CancellationToken ct)
    {
        var logger = loggerFactory.CreateLogger("TelegramWebhook");
        var expectedSecret = options.Value.TelegramWebhookSecret;

        if (string.IsNullOrWhiteSpace(expectedSecret))
        {
            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        }

        if (!request.Headers.TryGetValue("X-Telegram-Bot-Api-Secret-Token", out var headerValues)
            || !IsValidWebhookSecret(headerValues.ToString(), expectedSecret))
        {
            logger.LogWarning("Rejected unauthorized Telegram webhook invocation");
            return Results.Unauthorized();
        }

        JsonDocument doc;
        try
        {
            doc = await JsonDocument.ParseAsync(request.Body, cancellationToken: ct);
        }
        catch (JsonException)
        {
            return Results.BadRequest();
        }

        using var _ = doc;
        var root = doc.RootElement;

        if (!root.TryGetProperty("message", out var message) || message.ValueKind != JsonValueKind.Object)
            return Results.Ok();

        if (!message.TryGetProperty("chat", out var chat) || chat.ValueKind != JsonValueKind.Object)
            return Results.Ok();

        // Aceptar solo chats privados (nunca vincular grupos ni canales).
        var chatType = chat.TryGetProperty("type", out var typeProp) ? typeProp.GetString() : null;
        if (!string.Equals(chatType, "private", StringComparison.Ordinal))
            return Results.Ok();

        if (!chat.TryGetProperty("id", out var idProp) || !idProp.TryGetInt64(out var rawChatId))
            return Results.Ok();

        var chatId = rawChatId.ToString(CultureInfo.InvariantCulture);
        var username = chat.TryGetProperty("username", out var usernameProp)
            ? usernameProp.GetString()
            : null;

        var text = message.TryGetProperty("text", out var textProp)
            ? textProp.GetString()?.Trim()
            : null;

        if (string.IsNullOrEmpty(text))
            return Results.Ok();

        var parts = text.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var command = parts[0];
        var isStartCommand = command.Equals("/start", StringComparison.OrdinalIgnoreCase)
            || command.StartsWith("/start@", StringComparison.OrdinalIgnoreCase);

        if (!isStartCommand)
            return Results.Ok();

        if (parts.Length < 2)
        {
            await telegram.SendMessageAsync(
                chatId,
                "Para vincular tu cuenta, entrá a CheAnota > Ajustes > Vincular Telegram y abrí el enlace generado.",
                ct);
            return Results.Ok();
        }

        var tokenHash = ComputeSha256Hex(parts[1]);
        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;

        var linkToken = await db.TelegramLinkTokens
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.TokenHash == tokenHash, ct);

        if (linkToken is null || linkToken.UsedAtUtc.HasValue || linkToken.ExpiresAtUtc <= nowUtc)
        {
            await telegram.SendMessageAsync(
                chatId,
                "Ese enlace de vinculación expiró o ya fue usado. Generá uno nuevo desde CheAnota > Ajustes.",
                ct);
            return Results.Ok();
        }

        // Consumo atómico: evita que un reintento concurrente use el mismo token dos veces.
        var claimed = await db.TelegramLinkTokens
            .Where(x => x.Id == linkToken.Id && x.UsedAtUtc == null && x.ExpiresAtUtc > nowUtc)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.UsedAtUtc, nowUtc), ct);

        if (claimed == 0)
            return Results.Ok();

        await using var transaction = await db.Database.BeginTransactionAsync(ct);

        // Si este chat ya estaba en otra cuenta (pruebas de demo), se elimina primero para no violar el índice único.
        await db.UserNotificationChannels
            .Where(x => x.Channel == NotificationChannels.Telegram
                        && x.ExternalChatId == chatId
                        && x.UserId != linkToken.UserId)
            .ExecuteDeleteAsync(ct);

        var existingByUser = await db.UserNotificationChannels
            .FirstOrDefaultAsync(
                x => x.UserId == linkToken.UserId && x.Channel == NotificationChannels.Telegram,
                ct);

        if (existingByUser is null)
        {
            db.UserNotificationChannels.Add(new UserNotificationChannel
            {
                Id = Guid.NewGuid(),
                UserId = linkToken.UserId,
                Channel = NotificationChannels.Telegram,
                ExternalChatId = chatId,
                ExternalUsername = username,
                IsEnabled = true,
                LinkedAtUtc = nowUtc,
                UpdatedAtUtc = nowUtc
            });
        }
        else
        {
            existingByUser.ExternalChatId = chatId;
            existingByUser.ExternalUsername = username;
            existingByUser.IsEnabled = true;
            existingByUser.LinkedAtUtc = nowUtc;
            existingByUser.UpdatedAtUtc = nowUtc;
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var confirmation = await telegram.SendMessageAsync(
            chatId,
            "Cuenta vinculada con CheAnota. Ya podés volver a la app para enviar una prueba y recibir tus recordatorios diarios.",
            ct);

        if (!confirmation.IsSuccess)
        {
            logger.LogWarning("Linked Telegram account for user {UserId}, but confirmation failed ({Status})",
                linkToken.UserId,
                confirmation.Status);
        }

        return Results.Ok();
    }

    private static string ComputeSha256Hex(string input)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(hash);
    }

    private static bool IsValidWebhookSecret(string provided, string expected)
    {
        var providedHash = SHA256.HashData(Encoding.UTF8.GetBytes(provided));
        var expectedHash = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        return CryptographicOperations.FixedTimeEquals(providedHash, expectedHash);
    }
}