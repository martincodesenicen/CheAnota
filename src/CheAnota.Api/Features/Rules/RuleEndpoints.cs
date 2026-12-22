using System.Security.Claims;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Common.Validation;
using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Features.Tags;
using Microsoft.EntityFrameworkCore;

namespace CheAnota.Api.Features.Rules;

public static class RuleEndpoints
{
    public static IEndpointRouteBuilder MapRuleEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/rules")
            .WithTags("Rules")
            .RequireAuthorization();

        group.MapPost("/", CreateRuleAsync)
            .AddEndpointFilter<ValidationFilter<RuleRequest>>()
            .WithName("CreateRule")
            .Produces<RuleResponse>(StatusCodes.Status201Created)
            .ProducesValidationProblem();

        group.MapGet("/", ListRulesAsync)
            .WithName("ListRules")
            .Produces<IReadOnlyList<RuleResponse>>(StatusCodes.Status200OK);

        group.MapGet("/{id:guid}", GetRuleByIdAsync)
            .WithName("GetRuleById")
            .Produces<RuleResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPut("/{id:guid}", UpdateRuleAsync)
            .AddEndpointFilter<ValidationFilter<RuleRequest>>()
            .WithName("UpdateRule")
            .Produces<RuleResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/{id:guid}/enabled", PatchEnabledAsync)
            .WithName("UpdateRuleEnabled")
            .Produces<RuleResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/{id:guid}", DeleteRuleAsync)
            .WithName("DeleteRule")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return app;
    }

    private static async Task<IResult> CreateRuleAsync(
        RuleRequest request,
        ClaimsPrincipal principal,
        AppDbContext db,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var rule = new Rule
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            CreatedAtUtc = timeProvider.GetUtcNow().UtcDateTime
        };

        ApplyRequest(rule, request);

        db.Rules.Add(rule);
        await db.SaveChangesAsync(ct);

        return Results.Created($"/api/rules/{rule.Id}", rule.ToResponse());
    }

    private static async Task<IResult> ListRulesAsync(
        bool? isEnabled,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var query = db.Rules
            .AsNoTracking()
            .Where(r => r.UserId == userId);

        if (isEnabled.HasValue)
        {
            query = query.Where(r => r.IsEnabled == isEnabled.Value);
        }

        var rules = await query
            .OrderByDescending(r => r.Priority)
            .ThenBy(r => r.CreatedAtUtc)
            .ThenBy(r => r.Id)
            .Select(r => new RuleResponse(
                r.Id,
                r.Name,
                r.Priority,
                r.IsEnabled,
                r.MatchField,
                r.MatchPattern,
                r.OverrideType,
                r.AssignTagName,
                r.AssignListName,
                r.CreatedAtUtc))
            .ToListAsync(ct);

        return Results.Ok(rules);
    }

    private static async Task<IResult> GetRuleByIdAsync(
        Guid id,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var rule = await db.Rules
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId, ct);

        return rule is null
            ? Results.Problem(title: "Regla no encontrada.", statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(rule.ToResponse());
    }

    private static async Task<IResult> UpdateRuleAsync(
        Guid id,
        RuleRequest request,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var rule = await db.Rules
            .FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId, ct);

        if (rule is null)
        {
            return Results.Problem(title: "Regla no encontrada.", statusCode: StatusCodes.Status404NotFound);
        }

        ApplyRequest(rule, request);
        await db.SaveChangesAsync(ct);

        return Results.Ok(rule.ToResponse());
    }

    private static async Task<IResult> PatchEnabledAsync(
        Guid id,
        PatchRuleEnabledRequest request,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var rule = await db.Rules
            .FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId, ct);

        if (rule is null)
        {
            return Results.Problem(title: "Regla no encontrada.", statusCode: StatusCodes.Status404NotFound);
        }

        rule.IsEnabled = request.IsEnabled;
        await db.SaveChangesAsync(ct);

        return Results.Ok(rule.ToResponse());
    }

    private static async Task<IResult> DeleteRuleAsync(
        Guid id,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var deleted = await db.Rules
            .Where(r => r.Id == id && r.UserId == userId)
            .ExecuteDeleteAsync(ct);

        return deleted == 0
            ? Results.Problem(title: "Regla no encontrada.", statusCode: StatusCodes.Status404NotFound)
            : Results.NoContent();
    }

    private static void ApplyRequest(Rule rule, RuleRequest request)
    {
        rule.Name = request.Name.Trim();
        rule.Priority = request.Priority;
        rule.IsEnabled = request.IsEnabled;
        rule.MatchField = request.MatchField;
        rule.MatchPattern = RulesEngine.NormalizePattern(request.MatchField, request.MatchPattern);
        rule.OverrideType = request.OverrideType;
        rule.AssignTagName = string.IsNullOrWhiteSpace(request.AssignTagName)
            ? null
            : TagHelpers.NormalizeName(request.AssignTagName);
        rule.AssignListName = string.IsNullOrWhiteSpace(request.AssignListName)
            ? null
            : request.AssignListName.Trim();
    }
}