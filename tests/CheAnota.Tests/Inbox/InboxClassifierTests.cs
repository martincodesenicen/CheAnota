using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Rules;
using CheAnota.Api.Integrations.Ai;
using CheAnota.Tests.Fakes;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace CheAnota.Tests.Inbox;

public sealed class InboxClassifierTests
{
    private const string ArgentinaTz = "America/Argentina/Buenos_Aires";

    private sealed class FixedTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
    }

    // Martes 2026-12-22 22:30 UTC -> 19:30 hora Argentina (UTC-3)
    private static readonly FixedTimeProvider Clock = new(new DateTimeOffset(2026, 12, 22, 22, 30, 0, TimeSpan.Zero));

    [Fact]
    public async Task ClassifyAsync_ValidJsonResponse_ReturnsClassifiedResult()
    {
        var fakeClient = FakeChatClient.ReturningText("""
            {
              "type": "Task",
              "title": "Pagar el gimnasio",
              "summary": null,
              "tags": ["#Finanzas", "gimnasio", "FINANZAS"],
              "dueDateLocal": "2026-12-25T18:00"
            }
            """);

        var classifier = CreateClassifier(fakeClient);

        var result = await classifier.ClassifyAsync("El viernes pagar el gimnasio", null, ArgentinaTz, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(ItemType.Task, result.SuggestedType);
        Assert.Equal("Pagar el gimnasio", result.Title);
        Assert.Null(result.Summary);
        Assert.Equal(["finanzas", "gimnasio"], result.Tags);
        // 18:00 UTC-3 -> 21:00 UTC
        Assert.Equal(new DateTime(2026, 12, 25, 21, 0, 0, DateTimeKind.Utc), result.DueDateUtc);
        Assert.Single(fakeClient.RecordedCalls);
    }

    [Fact]
    public async Task ClassifyAsync_DateOnlyString_ConvertsToEndOfLocalDayInUtc()
    {
        var fakeClient = FakeChatClient.ReturningText("""
            {
              "type": "Task",
              "title": "Pagar el gimnasio",
              "summary": null,
              "tags": ["finanzas"],
              "dueDateLocal": "2026-12-25"
            }
            """);

        var classifier = CreateClassifier(fakeClient);

        var result = await classifier.ClassifyAsync("El viernes pagar el gimnasio", null, ArgentinaTz, CancellationToken.None);

        Assert.True(result.Succeeded);
        // 2026-12-25 23:59 UTC-3 -> 2026-12-26 02:59 UTC
        Assert.Equal(new DateTime(2026, 12, 26, 2, 59, 0, DateTimeKind.Utc), result.DueDateUtc);
    }

    [Fact]
    public async Task ClassifyAsync_InvalidJson_ReturnsFallbackWithoutThrowing()
    {
        var fakeClient = FakeChatClient.ReturningText("perdón, no pude procesar esto en JSON");
        var classifier = CreateClassifier(fakeClient);

        var result = await classifier.ClassifyAsync("Nota suelta", null, ArgentinaTz, CancellationToken.None);

        Assert.False(result.Succeeded);
        Assert.Empty(result.Tags);
        Assert.Null(result.DueDateUtc);
    }

    [Fact]
    public async Task ClassifyAsync_ClientThrows_ReturnsFallbackWithoutThrowing()
    {
        var fakeClient = FakeChatClient.Throwing(new HttpRequestException("429 Too Many Requests"));
        var classifier = CreateClassifier(fakeClient);

        var result = await classifier.ClassifyAsync("Nota suelta", null, ArgentinaTz, CancellationToken.None);

        Assert.False(result.Succeeded);
    }

    [Fact]
    public async Task ClassifyAsync_ClientHangsBeyondTimeout_ReturnsFallbackWithoutThrowing()
    {
        var hangingClient = new FakeChatClient(async (_, _, ct) =>
        {
            await Task.Delay(TimeSpan.FromSeconds(10), ct);
            return new ChatResponse(new ChatMessage(ChatRole.Assistant, "{}"));
        });

        var classifier = CreateClassifier(hangingClient, timeoutSeconds: 1);

        var result = await classifier.ClassifyAsync("Nota lenta", null, ArgentinaTz, CancellationToken.None);

        Assert.False(result.Succeeded);
    }

    [Fact]
    public async Task ClassifyAsync_DisabledChatClient_ReturnsFallbackWithoutThrowing()
    {
        var classifier = CreateClassifier(new DisabledChatClient());

        var result = await classifier.ClassifyAsync("Sin API key", null, ArgentinaTz, CancellationToken.None);

        Assert.False(result.Succeeded);
    }

    [Fact]
    public async Task ClassifyAsync_UnknownTypeAndOversizedFields_CoercesAndTruncatesSafely()
    {
        var longTitle = new string('A', 260);
        var longSummary = new string('B', 1200);
        var fakeClient = FakeChatClient.ReturningText($$"""
            {
              "type": "Todo",
              "title": "{{longTitle}}",
              "summary": "{{longSummary}}",
              "tags": ["uno", "dos", "tres", "cuatro", "cinco", "seis"],
              "dueDateLocal": "fecha-invalida"
            }
            """);

        var classifier = CreateClassifier(fakeClient);

        var result = await classifier.ClassifyAsync("Algo", null, ArgentinaTz, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Null(result.SuggestedType);
        Assert.Equal(200, result.Title!.Length);
        Assert.EndsWith("...", result.Title);
        Assert.Equal(1000, result.Summary!.Length);
        Assert.EndsWith("...", result.Summary);
        Assert.Equal(5, result.Tags.Count);
        Assert.Null(result.DueDateUtc);
    }

    [Fact]
    public void Merge_RulesOverrideTypeAndList_TagsMergedAndDeduplicated_AiFillsMetadata()
    {
        var item = new InboxItem
        {
            Id = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            RawContent = "Escuchar este disco https://open.spotify.com/album/1",
            Url = "https://open.spotify.com/album/1"
        };

        var ruleResult = new RuleEvaluationResult(
            OverrideType: ItemType.Task,
            AssignListName: "Música",
            Tags: ["música", "escuchar"],
            MatchedRuleIds: [Guid.NewGuid()]);

        var aiResult = new AiClassificationResult(
            Succeeded: true,
            SuggestedType: ItemType.Link, // Debe perder frente a la regla
            Title: "Escuchar nuevo álbum",
            Summary: "Link de Spotify para escuchar luego.",
            Tags: ["spotify", "música"], // "música" no debe duplicarse
            DueDateUtc: null);

        var mergedTags = InboxClassificationMerger.Apply(item, ruleResult, aiResult, "Fallback title");

        Assert.Equal(ItemType.Task, item.Type);
        Assert.Equal("Música", item.ListName);
        Assert.Equal("Escuchar nuevo álbum", item.Title);
        Assert.Equal("Link de Spotify para escuchar luego.", item.Summary);
        Assert.Equal(ClassificationStatus.Classified, item.ClassificationStatus);
        Assert.Equal(["música", "escuchar", "spotify"], mergedTags);
    }

    [Fact]
    public void Merge_FallbackResult_PreservesRuleOverridesAndInitialTitle()
    {
        var item = new InboxItem
        {
            Id = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            RawContent = "Escuchar disco nuevo"
        };

        var ruleResult = new RuleEvaluationResult(
            OverrideType: ItemType.Task,
            AssignListName: "Música",
            Tags: ["música"],
            MatchedRuleIds: [Guid.NewGuid()]);

        var mergedTags = InboxClassificationMerger.Apply(
            item,
            ruleResult,
            AiClassificationResult.Fallback,
            "Escuchar disco nuevo");

        Assert.Equal(ItemType.Task, item.Type);
        Assert.Equal("Música", item.ListName);
        Assert.Equal("Escuchar disco nuevo", item.Title);
        Assert.Null(item.Summary);
        Assert.Equal(ClassificationStatus.Fallback, item.ClassificationStatus);
        Assert.Equal(["música"], mergedTags);
    }

    private static InboxClassifier CreateClassifier(IChatClient chatClient, int timeoutSeconds = 5) =>
        new(
            chatClient,
            Options.Create(new AiOptions
            {
                Model = "fake-model",
                TimeoutSeconds = timeoutSeconds
            }),
            Clock,
            NullLogger<InboxClassifier>.Instance);
}