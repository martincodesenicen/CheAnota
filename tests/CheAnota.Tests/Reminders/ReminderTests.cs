using System.Net;
using System.Text.Json;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Reminders;
using CheAnota.Api.Integrations.Notifications;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace CheAnota.Tests.Reminders;

public sealed class ReminderTests
{
    private sealed class StubHttpMessageHandler(
        Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        public string? LastBody { get; private set; }
        public HttpMethod? LastMethod { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            LastMethod = request.Method;
            LastBody = request.Content is not null
                ? await request.Content.ReadAsStringAsync(cancellationToken)
                : null;

            return await handler(request, cancellationToken);
        }
    }

    [Theory]
    [InlineData(null, "super-secret", false)]
    [InlineData("", "super-secret", false)]
    [InlineData("Basic super-secret", "super-secret", false)]
    [InlineData("Bearer ", "super-secret", false)]
    [InlineData("Bearer wrong-secret", "super-secret", false)]
    [InlineData("Bearer super-secret", null, false)]
    [InlineData("Bearer super-secret", "", false)]
    [InlineData("Bearer super-secret", "super-secret", true)]
    [InlineData("bearer super-secret", "super-secret", true)]
    public void CronSecretVerifier_ValidatesBearerHeaderStrictly(
        string? authHeader,
        string? expectedSecret,
        bool expectedResult)
    {
        var actual = CronSecretVerifier.IsAuthorized(authHeader, expectedSecret);
        Assert.Equal(expectedResult, actual);
    }

    [Fact]
    public void ReminderMessageFormatter_FormatsOverdueAndDueTodaySections()
    {
        var notification = new ReminderNotification(
            Guid.NewGuid(),
            "martin@test.com",
            new DateOnly(2026, 12, 22),
            "America/Argentina/Buenos_Aires",
            Overdue:
            [
                new ReminderItemSummary(Guid.NewGuid(), "Pagar alquiler", ItemType.Task, "Hogar", new DateTime(2026, 12, 20, 23, 59, 0))
            ],
            DueToday:
            [
                new ReminderItemSummary(Guid.NewGuid(), "Pagar gimnasio", ItemType.Task, null, new DateTime(2026, 12, 22, 18, 0, 0))
            ]);

        var text = ReminderMessageFormatter.Format(notification, ReminderMessageFormatter.DiscordMaxLength);

        Assert.Contains("22/12/2026", text);
        Assert.Contains("Vencidas (1)", text);
        Assert.Contains("Pagar alquiler (venció 20/12 23:59) [Hogar]", text);
        Assert.Contains("Vencen hoy (1)", text);
        Assert.Contains("Pagar gimnasio (18:00)", text);
    }

    [Fact]
    public void ReminderMessageFormatter_TruncatesSafelyWithinMaxLength()
    {
        var items = Enumerable.Range(1, 50)
            .Select(i => new ReminderItemSummary(
                Guid.NewGuid(),
                $"Tarea número {i} con un título bastante largo para probar el límite de caracteres de Discord",
                ItemType.Task,
                "Trabajo",
                new DateTime(2026, 12, 22, 18, 0, 0)))
            .ToList();

        var notification = new ReminderNotification(
            Guid.NewGuid(),
            "martin@test.com",
            new DateOnly(2026, 12, 22),
            "America/Argentina/Buenos_Aires",
            Overdue: [],
            DueToday: items);

        var text = ReminderMessageFormatter.Format(notification, ReminderMessageFormatter.DiscordMaxLength);

        Assert.True(text.Length <= ReminderMessageFormatter.DiscordMaxLength);
        Assert.Contains("más)", text);
    }

    [Fact]
    public async Task DiscordNotificationSender_SendsSafePayloadAndHandlesNoContent()
    {
        var handler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.NoContent)));

        using var httpClient = new HttpClient(handler);
        var sender = new DiscordNotificationSender(
            httpClient,
            Options.Create(new NotificationOptions
            {
                Provider = "Discord",
                DiscordWebhookUrl = "https://discord.com/api/webhooks/123/fake-token"
            }),
            NullLogger<DiscordNotificationSender>.Instance);

        var result = await sender.SendAsync(BuildSampleNotification(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(HttpMethod.Post, handler.LastMethod);
        Assert.NotNull(handler.LastBody);

        using var doc = JsonDocument.Parse(handler.LastBody!);
        Assert.True(doc.RootElement.TryGetProperty("content", out var content));
        Assert.Contains("Pagar gimnasio", content.GetString());
        Assert.Equal(0, doc.RootElement.GetProperty("allowed_mentions").GetProperty("parse").GetArrayLength());
    }

    [Fact]
    public async Task DiscordNotificationSender_ReturnsFailureOnServerErrorOrNetworkException()
    {
        var errorHandler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)));

        using var errorClient = new HttpClient(errorHandler);
        var errorSender = new DiscordNotificationSender(
            errorClient,
            Options.Create(new NotificationOptions
            {
                Provider = "Discord",
                DiscordWebhookUrl = "https://discord.com/api/webhooks/123/fake-token"
            }),
            NullLogger<DiscordNotificationSender>.Instance);

        var serverResult = await errorSender.SendAsync(BuildSampleNotification(), CancellationToken.None);
        Assert.False(serverResult.Succeeded);

        var netHandler = new StubHttpMessageHandler((_, _) =>
            throw new HttpRequestException("Network down"));

        using var netClient = new HttpClient(netHandler);
        var netSender = new DiscordNotificationSender(
            netClient,
            Options.Create(new NotificationOptions
            {
                Provider = "Discord",
                DiscordWebhookUrl = "https://discord.com/api/webhooks/123/fake-token"
            }),
            NullLogger<DiscordNotificationSender>.Instance);

        var netResult = await netSender.SendAsync(BuildSampleNotification(), CancellationToken.None);
        Assert.False(netResult.Succeeded);
    }
	
	[Theory]
    [InlineData(HttpStatusCode.OK, TelegramSendStatus.Ok, true)]
    [InlineData(HttpStatusCode.Forbidden, TelegramSendStatus.Blocked, false)]
    [InlineData(HttpStatusCode.TooManyRequests, TelegramSendStatus.RateLimited, false)]
    [InlineData(HttpStatusCode.BadRequest, TelegramSendStatus.PermanentError, false)]
    [InlineData(HttpStatusCode.InternalServerError, TelegramSendStatus.TransientError, false)]
    public async Task TelegramBotSender_MapsHttpStatusesAccurately(
        HttpStatusCode statusCode,
        TelegramSendStatus expectedStatus,
        bool expectedSuccess)
    {
        var handler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(statusCode)));

        using var httpClient = new HttpClient(handler);
        var sender = new TelegramBotSender(
            httpClient,
            Options.Create(new NotificationOptions
            {
                Provider = "Telegram",
                TelegramBotToken = "123456:fake-token",
                TelegramBotUsername = "@CheAnotaBot",
                TelegramWebhookSecret = "webhook-secret-123"
            }),
            NullLogger<TelegramBotSender>.Instance);

        var result = await sender.SendMessageAsync("987654321", "Prueba", CancellationToken.None);

        Assert.Equal("CheAnotaBot", sender.BotUsername);
        Assert.True(sender.IsLinkingConfigured);
        Assert.Equal(expectedStatus, result.Status);
        Assert.Equal(expectedSuccess, result.IsSuccess);
    }

    [Fact]
    public async Task TelegramBotSender_ReturnsNotConfiguredWhenTokenMissing()
    {
        var handler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)));

        using var httpClient = new HttpClient(handler);
        var sender = new TelegramBotSender(
            httpClient,
            Options.Create(new NotificationOptions { Provider = "Telegram" }),
            NullLogger<TelegramBotSender>.Instance);

        var result = await sender.SendMessageAsync("987654321", "Prueba", CancellationToken.None);

        Assert.False(sender.CanSend);
        Assert.False(sender.IsLinkingConfigured);
        Assert.Equal(TelegramSendStatus.NotConfigured, result.Status);
    }

    [Fact]
    public async Task TelegramBotSender_ReturnsTransientErrorWithoutLeakingTokenOnNetworkFailure()
    {
        const string fakeToken = "123456:super-secret-bot-token";
        var handler = new StubHttpMessageHandler((_, _) =>
            throw new HttpRequestException($"Failure calling https://api.telegram.org/bot{fakeToken}/sendMessage"));

        using var httpClient = new HttpClient(handler);
        var sender = new TelegramBotSender(
            httpClient,
            Options.Create(new NotificationOptions
            {
                Provider = "Telegram",
                TelegramBotToken = fakeToken
            }),
            NullLogger<TelegramBotSender>.Instance);

        var result = await sender.SendMessageAsync("987654321", "Prueba", CancellationToken.None);

        Assert.Equal(TelegramSendStatus.TransientError, result.Status);
        Assert.DoesNotContain(fakeToken, result.ErrorDetail ?? string.Empty);
    }

    private static ReminderNotification BuildSampleNotification() =>
        new(
            Guid.NewGuid(),
            "martin@test.com",
            new DateOnly(2026, 12, 22),
            "America/Argentina/Buenos_Aires",
            Overdue: [],
            DueToday:
            [
                new ReminderItemSummary(Guid.NewGuid(), "Pagar gimnasio", ItemType.Task, null, new DateTime(2026, 12, 22, 18, 0, 0))
            ]);
}