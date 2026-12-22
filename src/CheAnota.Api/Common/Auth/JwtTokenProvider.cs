using System.Text;
using CheAnota.Api.Domain.Entities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace CheAnota.Api.Common.Auth;

public sealed record TokenResult(string AccessToken, DateTime ExpiresAtUtc);

public interface ITokenProvider
{
    TokenResult Generate(User user);
}

public sealed class JwtTokenProvider(
    IOptions<JwtOptions> options,
    TimeProvider timeProvider) : ITokenProvider
{
    private readonly JwtOptions _options = options.Value;
    private readonly JsonWebTokenHandler _handler = new();

    public TokenResult Generate(User user)
    {
        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        var expiresAtUtc = nowUtc.AddHours(_options.ExpiryHours);

        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.SigningKey));
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = _options.Issuer,
            Audience = _options.Audience,
            IssuedAt = nowUtc,
            NotBefore = nowUtc,
            Expires = expiresAtUtc,
            Claims = new Dictionary<string, object>
            {
                [JwtRegisteredClaimNames.Sub] = user.Id.ToString(),
                [JwtRegisteredClaimNames.Email] = user.Email,
                [JwtRegisteredClaimNames.Jti] = Guid.NewGuid().ToString(),
                ["role"] = user.Role.ToString()
            },
            SigningCredentials = credentials
        };

        var token = _handler.CreateToken(descriptor);
        return new TokenResult(token, expiresAtUtc);
    }
}