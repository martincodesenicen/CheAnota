using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Tags;
using FluentValidation;

namespace CheAnota.Api.Features.Inbox;

public sealed record CreateInboxItemRequest(
    string? RawContent = null,
    string? Url = null);

public sealed record UpdateInboxItemRequest(
    string Title,
    string? Summary,
    ItemType Type,
    ItemStatus Status,
    string? ListName,
    DateTimeOffset? DueDate,
    IReadOnlyList<string>? Tags);

public sealed record PatchItemStatusRequest(ItemStatus Status);

public sealed record ListInboxItemsQuery(
    ItemType? Type = null,
    ItemStatus? Status = null,
    ClassificationStatus? ClassificationStatus = null,
    string? Tag = null,
    string? List = null,
    string? Q = null,
    int? Page = null,
    int? PageSize = null);

public sealed record InboxItemResponse(
    Guid Id,
    string RawContent,
    string? Url,
    string Title,
    string? Summary,
    ItemType Type,
    ItemStatus Status,
    ClassificationStatus ClassificationStatus,
    string? ListName,
    DateTime? DueDateUtc,
    IReadOnlyList<string> Tags,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc);

public sealed record TodayResponse(
    DateOnly LocalDate,
    string TimeZoneId,
    IReadOnlyList<InboxItemResponse> Overdue,
    IReadOnlyList<InboxItemResponse> DueToday);

public static class InboxMappings
{
    public static InboxItemResponse ToResponse(this InboxItem item) =>
        new(
            item.Id,
            item.RawContent,
            item.Url,
            item.Title,
            item.Summary,
            item.Type,
            item.Status,
            item.ClassificationStatus,
            item.ListName,
            item.DueDateUtc,
            item.Tags.OrderBy(t => t.Name).Select(t => t.Name).ToList(),
            item.CreatedAtUtc,
            item.UpdatedAtUtc);
}

public sealed class CreateInboxItemRequestValidator : AbstractValidator<CreateInboxItemRequest>
{
    public CreateInboxItemRequestValidator()
    {
        RuleFor(x => x)
            .Must(x => !string.IsNullOrWhiteSpace(x.RawContent) || !string.IsNullOrWhiteSpace(x.Url))
            .WithMessage("Debés enviar texto, una URL o ambos.");

        RuleFor(x => x.RawContent)
            .MaximumLength(4000)
            .When(x => x.RawContent is not null);

        RuleFor(x => x.Url)
            .MaximumLength(2048)
            .Must(InboxHelpers.IsValidHttpUrl)
            .WithMessage("La URL debe ser válida y usar esquema http o https.")
            .When(x => !string.IsNullOrWhiteSpace(x.Url));
    }
}

public sealed class UpdateInboxItemRequestValidator : AbstractValidator<UpdateInboxItemRequest>
{
    public UpdateInboxItemRequestValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty().WithMessage("El título es obligatorio.")
            .MaximumLength(200);

        RuleFor(x => x.Summary)
            .MaximumLength(1000)
            .When(x => x.Summary is not null);

        RuleFor(x => x.ListName)
            .MaximumLength(100)
            .When(x => x.ListName is not null);

        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Status).IsInEnum();

        RuleFor(x => x.Tags)
            .Must(tags => tags is null || tags.Count <= 20)
            .WithMessage("Podés asignar hasta 20 etiquetas por ítem.");

        RuleForEach(x => x.Tags!)
            .Must(tag => !string.IsNullOrWhiteSpace(tag) && TagHelpers.NormalizeName(tag).Length is >= 1 and <= 64)
            .WithMessage("Cada etiqueta debe tener entre 1 y 64 caracteres.")
            .When(x => x.Tags is not null);
    }
}

public sealed class PatchItemStatusRequestValidator : AbstractValidator<PatchItemStatusRequest>
{
    public PatchItemStatusRequestValidator()
    {
        RuleFor(x => x.Status).IsInEnum();
    }
}

public sealed class ListInboxItemsQueryValidator : AbstractValidator<ListInboxItemsQuery>
{
    public ListInboxItemsQueryValidator()
    {
        RuleFor(x => x.Type).IsInEnum().When(x => x.Type.HasValue);
        RuleFor(x => x.Status).IsInEnum().When(x => x.Status.HasValue);
        RuleFor(x => x.ClassificationStatus).IsInEnum().When(x => x.ClassificationStatus.HasValue);

        RuleFor(x => x.Tag).MaximumLength(64).When(x => x.Tag is not null);
        RuleFor(x => x.List).MaximumLength(100).When(x => x.List is not null);
        RuleFor(x => x.Q).MaximumLength(200).When(x => x.Q is not null);

        RuleFor(x => x.Page)
            .GreaterThanOrEqualTo(1)
            .When(x => x.Page.HasValue);

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100)
            .When(x => x.PageSize.HasValue);
    }
}