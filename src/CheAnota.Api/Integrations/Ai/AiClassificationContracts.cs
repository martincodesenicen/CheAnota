using System.ComponentModel;
using System.Globalization;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Inbox;
using CheAnota.Api.Features.Rules;
using CheAnota.Api.Features.Tags;

namespace CheAnota.Api.Integrations.Ai;

/// <summary>
/// Contrato tipado que le pedimos al LLM (Microsoft.Extensions.AI genera el JSON Schema a partir de este record).
/// Usamos string en vez del enum directo y fecha local para validar/parsear sin excepciones.
/// </summary>
public sealed record AiClassificationPayload(
    [property: Description("Uno de: Note, Task o Link. Usá Task si hay una acción concreta o vencimiento; Link si el aporte principal es una URL para leer/ver/escuchar; Note en los demás casos.")]
    string? Type,

    [property: Description("Título corto y claro en el mismo idioma de la entrada (máximo 80 caracteres).")]
    string? Title,

    [property: Description("Resumen breve de 1 oración si la entrada es larga o es un link con contexto; null si es muy corta o evidente.")]
    string? Summary,

    [property: Description("Hasta 5 etiquetas cortas y relevantes en minúsculas (sin #).")]
    IReadOnlyList<string>? Tags,

    [property: Description("Fecha límite solo si la entrada menciona un plazo o momento. Formato YYYY-MM-DD si no hay hora específica, o YYYY-MM-DDTHH:mm en hora local del usuario si menciona hora. null si no hay fecha.")]
    string? DueDateLocal);

public sealed record AiClassificationResult(
    bool Succeeded,
    ItemType? SuggestedType,
    string? Title,
    string? Summary,
    IReadOnlyList<string> Tags,
    DateTime? DueDateUtc)
{
    public static AiClassificationResult Fallback { get; } =
        new(false, null, null, null, [], null);
}

public static class InboxClassificationMerger
{
    private const int MaxTagsPerItem = 20;

    /// <summary>
    /// Aplica el resultado de reglas deterministas y, sobre esa base, el enriquecimiento de la IA.
    /// Prioridad: RulesEngine manda sobre Type y ListName; las tags se unen sin duplicados.
    /// </summary>
    public static IReadOnlyList<string> Apply(
        InboxItem item,
        RuleEvaluationResult ruleResult,
        AiClassificationResult aiResult,
        string initialTitle)
    {
        var defaultType = item.Url is not null ? ItemType.Link : ItemType.Note;

        item.Type = ruleResult.OverrideType
            ?? aiResult.SuggestedType
            ?? defaultType;

        item.ListName = ruleResult.AssignListName;

        if (aiResult.Succeeded)
        {
            item.Title = !string.IsNullOrWhiteSpace(aiResult.Title)
                ? aiResult.Title
                : initialTitle;
            item.Summary = aiResult.Summary;
            item.DueDateUtc = aiResult.DueDateUtc;
            item.ClassificationStatus = ClassificationStatus.Classified;
        }
        else
        {
            item.Title = initialTitle;
            item.Summary = null;
            item.DueDateUtc = null;
            item.ClassificationStatus = ClassificationStatus.Fallback;
        }

        return ruleResult.Tags
            .Concat(aiResult.Tags)
            .Select(TagHelpers.NormalizeName)
            .Where(t => t.Length is >= 1 and <= 64)
            .Distinct(StringComparer.Ordinal)
            .Take(MaxTagsPerItem)
            .ToList();
    }

    public static ItemType? ParseItemType(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return value.Trim().ToLowerInvariant() switch
        {
            "note" => ItemType.Note,
            "task" => ItemType.Task,
            "link" => ItemType.Link,
            _ => null
        };
    }

    public static DateTime? ParseDueDateUtc(string? rawDate, TimeZoneInfo userTimeZone)
    {
        if (string.IsNullOrWhiteSpace(rawDate))
        {
            return null;
        }

        var trimmed = rawDate.Trim();

        // 1) Fecha pura ("2026-12-25") -> final del día local (23:59) para no disparar vencido durante el día.
        if (DateOnly.TryParseExact(trimmed, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dateOnly))
        {
            var localEndOfDay = dateOnly.ToDateTime(new TimeOnly(23, 59), DateTimeKind.Unspecified);
            return ConvertLocalToUtcSafely(localEndOfDay, userTimeZone);
        }

        // 2) Fecha-hora con offset explícito ("2026-12-25T18:00:00-03:00" o "...Z").
        if ((trimmed.EndsWith('Z') || trimmed.EndsWith('z') || HasExplicitOffset(trimmed))
            && DateTimeOffset.TryParse(trimmed, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto))
        {
            return dto.ToUniversalTime().UtcDateTime;
        }

        // 3) Fecha-hora local sin offset ("2026-12-25T18:00" o "2026-12-25T18:00:00").
        if (DateTime.TryParse(trimmed, CultureInfo.InvariantCulture, DateTimeStyles.None, out var localDateTime))
        {
            var unspecified = DateTime.SpecifyKind(localDateTime, DateTimeKind.Unspecified);
            return ConvertLocalToUtcSafely(unspecified, userTimeZone);
        }

        return null;
    }

    private static DateTime ConvertLocalToUtcSafely(DateTime localUnspecified, TimeZoneInfo timeZone)
    {
        var safeLocal = timeZone.IsInvalidTime(localUnspecified)
            ? localUnspecified.AddHours(1)
            : localUnspecified;

        return TimeZoneInfo.ConvertTimeToUtc(safeLocal, timeZone);
    }

    private static bool HasExplicitOffset(string value)
    {
        var tIndex = value.IndexOf('T');
        if (tIndex < 0)
        {
            tIndex = value.IndexOf('t');
        }

        if (tIndex < 0)
        {
            return false;
        }

        var timePart = value[(tIndex + 1)..];
        return timePart.Contains('+') || timePart.Contains('-');
    }
}