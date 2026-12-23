using System.Linq.Expressions;
using System.Security.Claims;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Common.Pagination;
using CheAnota.Api.Common.Validation;
using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Tags;
using Microsoft.EntityFrameworkCore;
using CheAnota.Api.Features.Rules;
using CheAnota.Api.Integrations.Ai;
using CheAnota.Api.Integrations.Links;

namespace CheAnota.Api.Features.Inbox;

public static class InboxEndpoints
{
    private const int DefaultPage = 1;
    private const int DefaultPageSize = 20;

    private static readonly Expression<Func<InboxItem, InboxItemResponse>> ToResponseExpression =
        item => new InboxItemResponse(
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

    public static IEndpointRouteBuilder MapInboxEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/inbox")
            .WithTags("Inbox")
            .RequireAuthorization();

        group.MapPost("/", CaptureItemAsync)
            .AddEndpointFilter<ValidationFilter<CreateInboxItemRequest>>()
            .WithName("CaptureInboxItem")
            .Produces<InboxItemResponse>(StatusCodes.Status201Created)
            .ProducesValidationProblem();

        group.MapGet("/", ListItemsAsync)
            .AddEndpointFilter<ValidationFilter<ListInboxItemsQuery>>()
            .WithName("ListInboxItems")
            .Produces<PagedResponse<InboxItemResponse>>(StatusCodes.Status200OK)
            .ProducesValidationProblem();

        group.MapGet("/today", GetTodayAsync)
            .WithName("GetTodayItems")
            .Produces<TodayResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/{id:guid}", GetItemByIdAsync)
            .WithName("GetInboxItemById")
            .Produces<InboxItemResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPut("/{id:guid}", UpdateItemAsync)
            .AddEndpointFilter<ValidationFilter<UpdateInboxItemRequest>>()
            .WithName("UpdateInboxItem")
            .Produces<InboxItemResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/{id:guid}/status", PatchStatusAsync)
            .AddEndpointFilter<ValidationFilter<PatchItemStatusRequest>>()
            .WithName("UpdateInboxItemStatus")
            .Produces<InboxItemResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/{id:guid}", DeleteItemAsync)
            .WithName("DeleteInboxItem")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);
			
		group.MapPost("/{id:guid}/reclassify", ReclassifyItemAsync)
			.WithName("ReclassifyInboxItem")
			.Produces<InboxItemResponse>(StatusCodes.Status200OK)
			.ProducesProblem(StatusCodes.Status404NotFound);

        return app;
    }

	private static async Task<IResult> CaptureItemAsync(
		CreateInboxItemRequest request,
		ClaimsPrincipal principal,
		AppDbContext db,
		IInboxClassifier classifier,
		ILinkMetadataFetcher linkMetadataFetcher,
		TimeProvider timeProvider,
		ILoggerFactory loggerFactory,
		CancellationToken ct)
	{
		var userId = principal.GetRequiredUserId();

		var timeZoneId = await db.Users
			.AsNoTracking()
			.Where(u => u.Id == userId)
			.Select(u => u.TimeZoneId)
			.FirstOrDefaultAsync(ct);

		if (timeZoneId is null)
		{
			return Results.Problem(title: "Usuario no encontrado.", statusCode: StatusCodes.Status404NotFound);
		}

		var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
		var rawText = string.IsNullOrWhiteSpace(request.RawContent) ? null : request.RawContent.Trim();
		var explicitUrl = string.IsNullOrWhiteSpace(request.Url) ? null : request.Url.Trim();
		var effectiveUrl = explicitUrl ?? (rawText is not null ? InboxHelpers.ExtractFirstHttpUrl(rawText) : null);
		var effectiveRawContent = rawText ?? effectiveUrl!;
		var initialTitle = InboxHelpers.BuildInitialTitle(effectiveRawContent, effectiveUrl);

		// 1) Persistimos primero la captura (con reglas deterministas) para no perderla jamás.
		var item = new InboxItem
		{
			Id = Guid.NewGuid(),
			UserId = userId,
			RawContent = effectiveRawContent,
			Url = effectiveUrl,
			Title = initialTitle,
			Type = effectiveUrl is not null ? ItemType.Link : ItemType.Note,
			Status = ItemStatus.Pending,
			ClassificationStatus = ClassificationStatus.Pending,
			CreatedAtUtc = nowUtc,
			UpdatedAtUtc = nowUtc
		};

		var enabledRules = await db.Rules
			.AsNoTracking()
			.Where(r => r.UserId == userId && r.IsEnabled)
			.ToListAsync(ct);

		var ruleResult = RulesEngine.Evaluate(enabledRules, effectiveRawContent, effectiveUrl);

		if (ruleResult.OverrideType.HasValue)
		{
			item.Type = ruleResult.OverrideType.Value;
		}

		if (ruleResult.AssignListName is not null)
		{
			item.ListName = ruleResult.AssignListName;
		}

		if (ruleResult.Tags.Count > 0)
		{
			var initialTags = await TagHelpers.ResolveTagsAsync(db, userId, ruleResult.Tags, ct);
			foreach (var tag in initialTags)
			{
				item.Tags.Add(tag);
			}
		}

		db.InboxItems.Add(item);
		await db.SaveChangesAsync(ct);

		// 2) Enriquecemos con IA y fusionamos respetando la prioridad de las reglas.
		await ClassifyAndPersistAsync(item, ruleResult, initialTitle, timeZoneId, db, classifier, linkMetadataFetcher, timeProvider, loggerFactory, ct);

		return Results.Created($"/api/inbox/{item.Id}", item.ToResponse());
	}

	private static async Task<IResult> ReclassifyItemAsync(
		Guid id,
		ClaimsPrincipal principal,
		AppDbContext db,
		IInboxClassifier classifier,
		ILinkMetadataFetcher linkMetadataFetcher,
		TimeProvider timeProvider,
		ILoggerFactory loggerFactory,
		CancellationToken ct)
	{
		var userId = principal.GetRequiredUserId();

		var item = await db.InboxItems
			.Include(x => x.Tags)
			.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

		if (item is null)
		{
			return Results.Problem(title: "Ítem no encontrado.", statusCode: StatusCodes.Status404NotFound);
		}

		var timeZoneId = await db.Users
			.AsNoTracking()
			.Where(u => u.Id == userId)
			.Select(u => u.TimeZoneId)
			.FirstOrDefaultAsync(ct) ?? "UTC";

		var enabledRules = await db.Rules
			.AsNoTracking()
			.Where(r => r.UserId == userId && r.IsEnabled)
			.ToListAsync(ct);

		var ruleResult = RulesEngine.Evaluate(enabledRules, item.RawContent, item.Url);
		var initialTitle = InboxHelpers.BuildInitialTitle(item.RawContent, item.Url);

		await ClassifyAndPersistAsync(item, ruleResult, initialTitle, timeZoneId, db, classifier, linkMetadataFetcher, timeProvider, loggerFactory, ct);

		return Results.Ok(item.ToResponse());
	}

	private static async Task ClassifyAndPersistAsync(
		InboxItem item,
		RuleEvaluationResult ruleResult,
		string initialTitle,
		string timeZoneId,
		AppDbContext db,
		IInboxClassifier classifier,
		ILinkMetadataFetcher linkMetadataFetcher,
		TimeProvider timeProvider,
		ILoggerFactory loggerFactory,
		CancellationToken ct)
	{
		LinkMetadata? linkMetadata = null;
		if (!string.IsNullOrWhiteSpace(item.Url))
		{
			linkMetadata = await linkMetadataFetcher.FetchAsync(item.Url, ct);
		}

		// Si el usuario pegó solo la URL, el título real de la página mejora mucho el fallback.
		var effectiveInitialTitle = !string.IsNullOrWhiteSpace(linkMetadata?.Title)
									&& string.Equals(item.RawContent, item.Url, StringComparison.Ordinal)
			? linkMetadata.Title
			: initialTitle;

		var aiResult = await classifier.ClassifyAsync(item.RawContent, item.Url, timeZoneId, ct, linkMetadata);

		var mergedTagNames = InboxClassificationMerger.Apply(
			item,
			ruleResult,
			aiResult,
			effectiveInitialTitle,
			linkMetadata?.Description);

		var resolvedTags = await TagHelpers.ResolveTagsAsync(db, item.UserId, mergedTagNames, ct);

		item.Tags.Clear();
		foreach (var tag in resolvedTags)
		{
			item.Tags.Add(tag);
		}

		item.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
		await db.SaveChangesAsync(ct);

		var logger = loggerFactory.CreateLogger("Inbox");
		logger.LogInformation(
			"Processed inbox item {ItemId} for user {UserId}: rules={RuleCount}, hasLinkMetadata={HasLinkMetadata}, status={ClassificationStatus}",
			item.Id,
			item.UserId,
			ruleResult.MatchedRuleIds.Count,
			linkMetadata is not null,
			item.ClassificationStatus);
	}

    private static async Task<IResult> ListItemsAsync(
        [AsParameters] ListInboxItemsQuery query,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();
        var page = query.Page ?? DefaultPage;
        var pageSize = query.PageSize ?? DefaultPageSize;

        var itemsQuery = db.InboxItems
            .AsNoTracking()
            .Where(x => x.UserId == userId);

        if (query.Type.HasValue)
        {
            itemsQuery = itemsQuery.Where(x => x.Type == query.Type.Value);
        }

        if (query.Status.HasValue)
        {
            itemsQuery = itemsQuery.Where(x => x.Status == query.Status.Value);
        }

        if (query.ClassificationStatus.HasValue)
        {
            itemsQuery = itemsQuery.Where(x => x.ClassificationStatus == query.ClassificationStatus.Value);
        }

        if (!string.IsNullOrWhiteSpace(query.Tag))
        {
            var normalizedTag = TagHelpers.NormalizeName(query.Tag);
            itemsQuery = itemsQuery.Where(x => x.Tags.Any(t => t.Name == normalizedTag));
        }

        if (!string.IsNullOrWhiteSpace(query.List))
        {
            var escapedList = InboxHelpers.EscapeLikePattern(query.List.Trim());
            itemsQuery = itemsQuery.Where(x => x.ListName != null && EF.Functions.ILike(x.ListName, escapedList, "\\"));
        }

        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            var pattern = $"%{InboxHelpers.EscapeLikePattern(query.Q.Trim())}%";
            itemsQuery = itemsQuery.Where(x =>
                EF.Functions.ILike(x.Title, pattern, "\\")
                || EF.Functions.ILike(x.RawContent, pattern, "\\")
                || (x.Summary != null && EF.Functions.ILike(x.Summary, pattern, "\\"))
                || (x.Url != null && EF.Functions.ILike(x.Url, pattern, "\\")));
        }

        var totalCount = await itemsQuery.CountAsync(ct);

        var items = await itemsQuery
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(ToResponseExpression)
            .ToListAsync(ct);

        return Results.Ok(new PagedResponse<InboxItemResponse>(items, page, pageSize, totalCount));
    }

    private static async Task<IResult> GetTodayAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var timeZoneId = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.TimeZoneId)
            .FirstOrDefaultAsync(ct);

        if (timeZoneId is null)
        {
            return Results.Problem(title: "Usuario no encontrado.", statusCode: StatusCodes.Status404NotFound);
        }

        var tz = InboxHelpers.ResolveUserTimeZone(timeZoneId);
        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, tz);
        var localDate = DateOnly.FromDateTime(localNow);

        var startOfTodayLocal = localDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var startOfTomorrowLocal = localDate.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);

        // Evita excepción si una zona horaria salta la medianoche en un cambio de horario de verano.
        var startOfTodayUtc = TimeZoneInfo.ConvertTimeToUtc(
            tz.IsInvalidTime(startOfTodayLocal) ? startOfTodayLocal.AddHours(1) : startOfTodayLocal,
            tz);

        var startOfTomorrowUtc = TimeZoneInfo.ConvertTimeToUtc(
            tz.IsInvalidTime(startOfTomorrowLocal) ? startOfTomorrowLocal.AddHours(1) : startOfTomorrowLocal,
            tz);

        var dueItems = await db.InboxItems
            .AsNoTracking()
            .Where(x => x.UserId == userId
                        && x.Status == ItemStatus.Pending
                        && x.DueDateUtc != null
                        && x.DueDateUtc < startOfTomorrowUtc)
            .OrderBy(x => x.DueDateUtc)
            .ThenBy(x => x.Id)
            .Select(ToResponseExpression)
            .ToListAsync(ct);

        var overdue = dueItems.Where(x => x.DueDateUtc < startOfTodayUtc).ToList();
        var dueToday = dueItems.Where(x => x.DueDateUtc >= startOfTodayUtc).ToList();

        return Results.Ok(new TodayResponse(localDate, tz.Id, overdue, dueToday));
    }

    private static async Task<IResult> GetItemByIdAsync(
        Guid id,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var item = await db.InboxItems
            .AsNoTracking()
            .Where(x => x.Id == id && x.UserId == userId)
            .Select(ToResponseExpression)
            .FirstOrDefaultAsync(ct);

        return item is null
            ? Results.Problem(title: "Ítem no encontrado.", statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(item);
    }

    private static async Task<IResult> UpdateItemAsync(
        Guid id,
        UpdateInboxItemRequest request,
        ClaimsPrincipal principal,
        AppDbContext db,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var item = await db.InboxItems
            .Include(x => x.Tags)
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        if (item is null)
        {
            return Results.Problem(title: "Ítem no encontrado.", statusCode: StatusCodes.Status404NotFound);
        }

        item.Title = request.Title.Trim();
        item.Summary = string.IsNullOrWhiteSpace(request.Summary) ? null : request.Summary.Trim();
        item.Type = request.Type;
        item.Status = request.Status;
        item.ListName = string.IsNullOrWhiteSpace(request.ListName) ? null : request.ListName.Trim();
        item.DueDateUtc = request.DueDate?.ToUniversalTime().UtcDateTime;
        item.ClassificationStatus = ClassificationStatus.Manual;
        item.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;

        var normalizedTagNames = TagHelpers.NormalizeMany(request.Tags);
        var resolvedTags = await TagHelpers.ResolveTagsAsync(db, userId, normalizedTagNames, ct);

        item.Tags.Clear();
        foreach (var tag in resolvedTags)
        {
            item.Tags.Add(tag);
        }

        await db.SaveChangesAsync(ct);

        return Results.Ok(item.ToResponse());
    }

    private static async Task<IResult> PatchStatusAsync(
        Guid id,
        PatchItemStatusRequest request,
        ClaimsPrincipal principal,
        AppDbContext db,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var item = await db.InboxItems
            .Include(x => x.Tags)
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        if (item is null)
        {
            return Results.Problem(title: "Ítem no encontrado.", statusCode: StatusCodes.Status404NotFound);
        }

        item.Status = request.Status;
        item.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;

        await db.SaveChangesAsync(ct);

        return Results.Ok(item.ToResponse());
    }

    private static async Task<IResult> DeleteItemAsync(
        Guid id,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var deleted = await db.InboxItems
            .Where(x => x.Id == id && x.UserId == userId)
            .ExecuteDeleteAsync(ct);

        return deleted == 0
            ? Results.Problem(title: "Ítem no encontrado.", statusCode: StatusCodes.Status404NotFound)
            : Results.NoContent();
    }
}