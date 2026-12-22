using System.Security.Cryptography;
using System.Text;

namespace CheAnota.Api.Features.Reminders;

public static class CronSecretVerifier
{
    private const string BearerPrefix = "Bearer ";

    public static bool IsAuthorized(string? authorizationHeader, string? expectedSecret)
    {
        if (string.IsNullOrWhiteSpace(expectedSecret) || string.IsNullOrWhiteSpace(authorizationHeader))
        {
            return false;
        }

        if (!authorizationHeader.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var providedToken = authorizationHeader[BearerPrefix.Length..];
        if (string.IsNullOrEmpty(providedToken))
        {
            return false;
        }

        var expectedBytes = Encoding.UTF8.GetBytes(expectedSecret);
        var providedBytes = Encoding.UTF8.GetBytes(providedToken);

        return CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }
}