namespace CheAnota.Api.Domain.Entities;

public sealed class TelegramLinkToken
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    // SHA-256 en hex (64 caracteres). El token en texto plano nunca se persiste.
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? UsedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}