using System.Security.Claims;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace CheAnota.Api.Features.Tags;

public sealed record TagResponse(Guid Id, string Name, int ItemCount);

public static class TagEndpoints
{
    public static IEndpointRouteBuilder MapTagEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/tags")
            .WithTags("Tags")
            .RequireAuthorization();

        group.MapGet("/", ListTagsAsync)
            .WithName("ListTags")
            .Produces<IReadOnlyList<TagResponse>>(StatusCodes.Status200OK);

        group.MapDelete("/{id:guid}", DeleteTagAsync)
            .WithName("DeleteTag")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return app;
    }

    private static async Task<IResult> ListTagsAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var tags = await db.Tags
            .AsNoTracking()
            .Where(t => t.UserId == userId)
            .OrderBy(t => t.Name)
            .Select(t => new TagResponse(t.Id, t.Name, t.Items.Count))
            .ToListAsync(ct);

        return Results.Ok(tags);
    }

    private static async Task<IResult> DeleteTagAsync(
        Guid id,
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        // PostgreSQL borra las filas puente en InboxItemTags por ON DELETE CASCADE sin tocar los ítems.
        var deleted = await db.Tags
            .Where(t => t.Id == id && t.UserId == userId)
            .ExecuteDeleteAsync(ct);

        return deleted == 0
            ? Results.Problem(title: "Etiqueta no encontrada.", statusCode: StatusCodes.Status404NotFound)
            : Results.NoContent();
    }
}