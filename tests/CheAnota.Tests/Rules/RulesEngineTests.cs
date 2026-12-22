using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Rules;
using Xunit;

namespace CheAnota.Tests.Rules;

public sealed class RulesEngineTests
{
    private static readonly DateTime BaseTime = new(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Evaluate_ContentRuleMatchesCaseInsensitive_ReturnsTypeListAndNormalizedTag()
    {
        var rule = CreateRule(
            priority: 10,
            matchField: MatchField.Content,
            pattern: "escuchar, disco",
            overrideType: ItemType.Task,
            assignTag: "#Música",
            assignList: "Pendientes de música");

        var result = RulesEngine.Evaluate([rule], "ESCUCHAR el último DISCO de Charly", url: null);

        Assert.True(result.HasMatches);
        Assert.Equal([rule.Id], result.MatchedRuleIds);
        Assert.Equal(ItemType.Task, result.OverrideType);
        Assert.Equal("Pendientes de música", result.AssignListName);
        Assert.Equal(["música"], result.Tags);
    }

    [Theory]
    [InlineData("https://youtube.com/watch?v=123", true)]
    [InlineData("https://www.youtube.com/watch?v=123", true)]
    [InlineData("https://music.youtube.com/playlist?list=abc", true)]
    [InlineData("https://notyoutube.com/watch?v=123", false)]
    [InlineData("https://youtube.com.evil.com/phishing", false)]
    [InlineData("https://evil.com/?ref=youtube.com", false)]
    [InlineData("ftp://youtube.com/file", false)]
    [InlineData(null, false)]
    public void Evaluate_UrlDomainRule_MatchesExactAndSubdomainsWithoutFalsePositives(
        string? url,
        bool expectedMatch)
    {
        var rule = CreateRule(
            priority: 10,
            matchField: MatchField.UrlDomain,
            pattern: "https://www.YouTube.com/watch",
            assignTag: "video");

        var result = RulesEngine.Evaluate([rule], "Mirar esto", url);

        Assert.Equal(expectedMatch, result.HasMatches);
        Assert.Equal(expectedMatch ? ["video"] : [], result.Tags);
    }

    [Fact]
    public void Evaluate_DisabledRule_IsIgnored()
    {
        var disabledRule = CreateRule(
            priority: 100,
            matchField: MatchField.Content,
            pattern: "gimnasio",
            overrideType: ItemType.Task,
            assignTag: "salud",
            isEnabled: false);

        var result = RulesEngine.Evaluate([disabledRule], "Pagar el gimnasio", url: null);

        Assert.False(result.HasMatches);
        Assert.Null(result.OverrideType);
        Assert.Null(result.AssignListName);
        Assert.Empty(result.Tags);
    }

    [Fact]
    public void Evaluate_HigherPriorityWinsForTypeAndList_WhileTagsAreMergedAndDeduplicated()
    {
        var lowPriority = CreateRule(
            priority: 10,
            matchField: MatchField.Content,
            pattern: "disco",
            overrideType: ItemType.Task,
            assignTag: "Escuchar",
            assignList: "General");

        var highPriority = CreateRule(
            priority: 50,
            matchField: MatchField.UrlDomain,
            pattern: "spotify.com",
            overrideType: ItemType.Link,
            assignTag: "#música",
            assignList: "Música");

        var midPriorityDuplicateTag = CreateRule(
            priority: 30,
            matchField: MatchField.Content,
            pattern: "escuchar",
            assignTag: "escuchar");

        // Se pasan desordenadas a propósito para verificar el ordenamiento por prioridad.
        var result = RulesEngine.Evaluate(
            [lowPriority, highPriority, midPriorityDuplicateTag],
            "Escuchar este disco https://open.spotify.com/album/xyz",
            "https://open.spotify.com/album/xyz");

        Assert.Equal([highPriority.Id, midPriorityDuplicateTag.Id, lowPriority.Id], result.MatchedRuleIds);
        Assert.Equal(ItemType.Link, result.OverrideType);
        Assert.Equal("Música", result.AssignListName);
        Assert.Equal(["música", "escuchar"], result.Tags);
    }

    [Fact]
    public void Evaluate_SamePriority_OlderRuleWinsDeterministically()
    {
        var newer = CreateRule(
            priority: 20,
            matchField: MatchField.Content,
            pattern: "pagar",
            assignList: "Nueva",
            createdAtUtc: BaseTime.AddDays(5));

        var older = CreateRule(
            priority: 20,
            matchField: MatchField.Content,
            pattern: "pagar",
            assignList: "Vieja",
            createdAtUtc: BaseTime);

        var result = RulesEngine.Evaluate([newer, older], "Pagar internet", url: null);

        Assert.Equal([older.Id, newer.Id], result.MatchedRuleIds);
        Assert.Equal("Vieja", result.AssignListName);
    }

    [Fact]
    public void Evaluate_NoMatchingRules_ReturnsEmptyResult()
    {
        var rule = CreateRule(
            priority: 10,
            matchField: MatchField.Content,
            pattern: "receta",
            assignTag: "cocina");

        var result = RulesEngine.Evaluate([rule], "Llamar al dentista", url: null);

        Assert.False(result.HasMatches);
        Assert.Empty(result.MatchedRuleIds);
        Assert.Empty(result.Tags);
    }

    private static Rule CreateRule(
        int priority,
        MatchField matchField,
        string pattern,
        ItemType? overrideType = null,
        string? assignTag = null,
        string? assignList = null,
        bool isEnabled = true,
        DateTime? createdAtUtc = null) =>
        new()
        {
            Id = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Name = $"Rule {pattern}",
            Priority = priority,
            IsEnabled = isEnabled,
            MatchField = matchField,
            MatchPattern = pattern,
            OverrideType = overrideType,
            AssignTagName = assignTag,
            AssignListName = assignList,
            CreatedAtUtc = createdAtUtc ?? BaseTime
        };
}