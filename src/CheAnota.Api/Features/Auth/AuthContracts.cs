using CheAnota.Api.Domain.Entities;
using CheAnota.Api.Domain.Enums;
using FluentValidation;

namespace CheAnota.Api.Features.Auth;

public sealed record RegisterRequest(
    string Email,
    string Password,
    string? TimeZoneId);

public sealed record LoginRequest(
    string Email,
    string Password);

public sealed record UserResponse(
    Guid Id,
    string Email,
    UserRole Role,
    string TimeZoneId,
    DateTime CreatedAtUtc);

public sealed record AuthResponse(
    string AccessToken,
    DateTime ExpiresAtUtc,
    UserResponse User);

public static class AuthMappings
{
    public static UserResponse ToResponse(this User user) =>
        new(user.Id, user.Email, user.Role, user.TimeZoneId, user.CreatedAtUtc);
}

public sealed class RegisterRequestValidator : AbstractValidator<RegisterRequest>
{
    public RegisterRequestValidator()
    {
        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("El email es obligatorio.")
            .MaximumLength(256)
            .EmailAddress().WithMessage("El email no tiene un formato válido.");

        RuleFor(x => x.Password)
            .NotEmpty().WithMessage("La contraseña es obligatoria.")
            .MinimumLength(8).WithMessage("La contraseña debe tener al menos 8 caracteres.")
            .MaximumLength(128);

        RuleFor(x => x.TimeZoneId)
            .MaximumLength(100)
            .Must(BeValidTimeZone)
            .When(x => !string.IsNullOrWhiteSpace(x.TimeZoneId))
            .WithMessage("La zona horaria no es válida (ejemplo: 'America/Argentina/Buenos_Aires').");
    }

    private static bool BeValidTimeZone(string? timeZoneId) =>
        !string.IsNullOrWhiteSpace(timeZoneId) &&
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId.Trim(), out _);
}

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Password).NotEmpty().MaximumLength(128);
    }
}