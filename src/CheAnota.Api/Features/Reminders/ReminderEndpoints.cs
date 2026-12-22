namespace CheAnota.Api.Features.Reminders;

public static class ReminderEndpoints
{
    public static IEndpointRouteBuilder MapReminderEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/internal/reminders")
            .WithTags("Internal")
            .AllowAnonymous(); // No usa JWT de usuario sino CRON_SECRET

        group.MapPost("/run", RunDailyRemindersAsync)
            .WithName("RunDailyReminders")
            .Produces<ReminderRunResponse>(StatusCodes.Status200OK)
            .Produces<ReminderRunResponse>(StatusCodes.Status502BadGateway)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return app;
    }

    private static async Task<IResult> RunDailyRemindersAsync(
        HttpContext httpContext,
        IConfiguration configuration,
        ReminderRunner runner,
        ILoggerFactory loggerFactory,
        CancellationToken ct)
    {
        var logger = loggerFactory.CreateLogger("Reminders");
        var expectedSecret = configuration["CRON_SECRET"];

        if (string.IsNullOrWhiteSpace(expectedSecret))
        {
            logger.LogError("CRON_SECRET is not configured; refusing to execute reminder job");
            return Results.Problem(
                title: "El secreto del cron no está configurado.",
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        var authHeader = httpContext.Request.Headers.Authorization.ToString();
        if (!CronSecretVerifier.IsAuthorized(authHeader, expectedSecret))
        {
            logger.LogWarning("Rejected unauthorized reminder job invocation");
            return Results.Problem(
                title: "No autorizado.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var summary = await runner.RunAsync(ct);

        return summary.FailedUsers > 0
            ? Results.Json(summary, statusCode: StatusCodes.Status502BadGateway)
            : Results.Ok(summary);
    }
}