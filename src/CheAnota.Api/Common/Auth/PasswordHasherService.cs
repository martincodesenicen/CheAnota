using CheAnota.Api.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace CheAnota.Api.Common.Auth;

public enum PasswordVerifyStatus
{
    Failed,
    Success,
    SuccessRehashNeeded
}

public interface IPasswordHasher
{
    string Hash(User user, string password);
    PasswordVerifyStatus Verify(User user, string passwordHash, string providedPassword);
}

public sealed class PasswordHasherService : IPasswordHasher
{
    private readonly PasswordHasher<User> _inner = new();

    public string Hash(User user, string password) =>
        _inner.HashPassword(user, password);

    public PasswordVerifyStatus Verify(User user, string passwordHash, string providedPassword) =>
        _inner.VerifyHashedPassword(user, passwordHash, providedPassword) switch
        {
            PasswordVerificationResult.Success => PasswordVerifyStatus.Success,
            PasswordVerificationResult.SuccessRehashNeeded => PasswordVerifyStatus.SuccessRehashNeeded,
            _ => PasswordVerifyStatus.Failed
        };
}