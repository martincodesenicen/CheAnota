using CheAnota.Api.Data;

namespace CheAnota.Api.Features.Health;

public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/health").WithTags("Health");

        group.MapGet("/", () => Results.Ok(new { status = "ok" }))
            .WithName("GetLiveness");

        group.MapGet("/ready", async (
            AppDbContext db,
            ILoggerFactory loggerFactory,
            CancellationToken ct) =>
        {
            var logger = loggerFactory.CreateLogger("Health");

            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(TimeSpan.FromSeconds(5));

                var canConnect = await db.Database.CanConnectAsync(cts.Token);
                if (!canConnect)
                {
                    return Results.Problem(
                        title: "Database unavailable",
                        statusCode: StatusCodes.Status503ServiceUnavailable);
                }

                return Results.Ok(new { status = "ready", database = "ok" });
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Health readiness check failed connecting to PostgreSQL");
                return Results.Problem(
                    title: "Database unavailable",
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithName("GetReadiness");

        return app;
    }
}