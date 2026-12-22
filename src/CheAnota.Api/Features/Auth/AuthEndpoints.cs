using System.Security.Claims;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Common.Validation;
using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CheAnota.Api.Features.Auth;

public static class AuthEndpoints
{
    private const string DefaultTimeZone = "America/Argentina/Buenos_Aires";

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth").WithTags("Auth");

        group.MapPost("/register", RegisterAsync)
            .AddEndpointFilter<ValidationFilter<RegisterRequest>>()
            .AllowAnonymous()
            .WithName("RegisterUser")
            .Produces<AuthResponse>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/login", LoginAsync)
            .AddEndpointFilter<ValidationFilter<LoginRequest>>()
            .AllowAnonymous()
            .WithName("LoginUser")
            .Produces<AuthResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        group.MapGet("/me", GetMeAsync)
            .RequireAuthorization()
            .WithName("GetCurrentUser")
            .Produces<UserResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Endpoint mínimo para comprobar autorización por rol (AdminOnly)
        app.MapGet("/api/admin/ping", () => Results.Ok(new { role = nameof(UserRole.Admin), status = "ok" }))
            .WithTags("Admin")
            .RequireAuthorization(AuthorizationPolicies.AdminOnly)
            .WithName("AdminPing")
            .Produces(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        return app;
    }

    private static async Task<IResult> RegisterAsync(
        RegisterRequest request,
        AppDbContext db,
        IPasswordHasher passwordHasher,
        ITokenProvider tokenProvider,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var emailExists = await db.Users.AnyAsync(u => u.Email == normalizedEmail, ct);
        if (emailExists)
        {
            return Results.Problem(
                title: "Ya existe una cuenta registrada con ese email.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalizedEmail,
            Role = UserRole.User, // Nunca se acepta el rol desde el cliente
            TimeZoneId = string.IsNullOrWhiteSpace(request.TimeZoneId)
                ? DefaultTimeZone
                : request.TimeZoneId.Trim(),
            CreatedAtUtc = timeProvider.GetUtcNow().UtcDateTime
        };
        user.PasswordHash = passwordHasher.Hash(user, request.Password);

        db.Users.Add(user);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (
            ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Results.Problem(
                title: "Ya existe una cuenta registrada con ese email.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var token = tokenProvider.Generate(user);
        var response = new AuthResponse(token.AccessToken, token.ExpiresAtUtc, user.ToResponse());
        return Results.Created("/api/auth/me", response);
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        AppDbContext db,
        IPasswordHasher passwordHasher,
        ITokenProvider tokenProvider,
        CancellationToken ct)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalizedEmail, ct);
        if (user is null)
        {
            return Results.Problem(
                title: "Credenciales inválidas.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var verifyResult = passwordHasher.Verify(user, user.PasswordHash, request.Password);
        if (verifyResult == PasswordVerifyStatus.Failed)
        {
            return Results.Problem(
                title: "Credenciales inválidas.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        if (verifyResult == PasswordVerifyStatus.SuccessRehashNeeded)
        {
            user.PasswordHash = passwordHasher.Hash(user, request.Password);
            await db.SaveChangesAsync(ct);
        }

        var token = tokenProvider.Generate(user);
        return Results.Ok(new AuthResponse(token.AccessToken, token.ExpiresAtUtc, user.ToResponse()));
    }

    private static async Task<IResult> GetMeAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        CancellationToken ct)
    {
        var userId = principal.GetRequiredUserId();

        var user = await db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, ct);

        return user is null
            ? Results.Problem(title: "Usuario no encontrado.", statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(user.ToResponse());
    }
}