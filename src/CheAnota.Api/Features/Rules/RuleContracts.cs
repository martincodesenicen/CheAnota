using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Tags;
using FluentValidation;

namespace CheAnota.Api.Features.Rules;

public sealed record RuleRequest(
    string Name,
    int Priority,
    bool IsEnabled,
    MatchField MatchField,
    string MatchPattern,
    ItemType? OverrideType,
    string? AssignTagName,
    string? AssignListName);

public sealed record PatchRuleEnabledRequest(bool IsEnabled);

public sealed record RuleResponse(
    Guid Id,
    string Name,
    int Priority,
    bool IsEnabled,
    MatchField MatchField,
    string MatchPattern,
    ItemType? OverrideType,
    string? AssignTagName,
    string? AssignListName,
    DateTime CreatedAtUtc);

public static class RuleMappings
{
    public static RuleResponse ToResponse(this Rule rule) =>
        new(
            rule.Id,
            rule.Name,
            rule.Priority,
            rule.IsEnabled,
            rule.MatchField,
            rule.MatchPattern,
            rule.OverrideType,
            rule.AssignTagName,
            rule.AssignListName,
            rule.CreatedAtUtc);
}

public sealed class RuleRequestValidator : AbstractValidator<RuleRequest>
{
    public RuleRequestValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("El nombre de la regla es obligatorio.")
            .MaximumLength(120);

        RuleFor(x => x.Priority)
            .InclusiveBetween(0, 1000)
            .WithMessage("La prioridad debe estar entre 0 y 1000.");

        RuleFor(x => x.MatchField).IsInEnum();

        RuleFor(x => x.MatchPattern)
            .NotEmpty().WithMessage("El patrón de coincidencia es obligatorio.")
            .MaximumLength(200)
            .Must(HaveValidTerms)
            .WithMessage("El patrón debe contener al menos un término válido separado por comas.")
            .Must((req, pattern) => req.MatchField != MatchField.UrlDomain || HaveValidDomains(pattern))
            .WithMessage("Para UrlDomain cada término debe ser un dominio válido (ej. 'youtube.com, youtu.be').");

        RuleFor(x => x.OverrideType)
            .IsInEnum()
            .When(x => x.OverrideType.HasValue);

        RuleFor(x => x.AssignTagName)
            .Must(tag => TagHelpers.NormalizeName(tag!).Length is >= 1 and <= 64)
            .WithMessage("La etiqueta debe tener entre 1 y 64 caracteres.")
            .When(x => !string.IsNullOrWhiteSpace(x.AssignTagName));

        RuleFor(x => x.AssignListName)
            .MaximumLength(100)
            .When(x => x.AssignListName is not null);

        RuleFor(x => x)
            .Must(x => x.OverrideType.HasValue
                       || !string.IsNullOrWhiteSpace(x.AssignTagName)
                       || !string.IsNullOrWhiteSpace(x.AssignListName))
            .WithMessage("La regla debe definir al menos una acción: tipo, etiqueta o lista.");
    }

    private static bool HaveValidTerms(string? pattern) =>
        !string.IsNullOrWhiteSpace(pattern) && RulesEngine.SplitTerms(pattern).Count > 0;

    private static bool HaveValidDomains(string? pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern))
        {
            return false;
        }

        var terms = RulesEngine.SplitTerms(pattern);
        if (terms.Count == 0)
        {
            return false;
        }

        return terms.All(term =>
        {
            if (term.Any(char.IsWhiteSpace))
            {
                return false;
            }

            var normalized = RulesEngine.NormalizeDomainPattern(term);
            return !string.IsNullOrWhiteSpace(normalized) && normalized.Contains('.', StringComparison.Ordinal);
        });
    }
}