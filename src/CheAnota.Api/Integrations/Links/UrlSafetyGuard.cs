using System.Net;

namespace CheAnota.Api.Integrations.Links;

public static class UrlSafetyGuard
{
    private static readonly string[] BlockedExactHosts =
    [
        "localhost",
        "metadata.google.internal",
        "metadata.goog"
    ];

    private static readonly string[] BlockedHostSuffixes =
    [
        ".localhost",
        ".local",
        ".internal",
        ".home.arpa"
    ];

    public static bool TryValidateUri(string? rawUrl, out Uri? uri, out string? reason)
    {
        uri = null;
        reason = null;

        if (string.IsNullOrWhiteSpace(rawUrl)
            || !Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var parsed))
        {
            reason = "URL inválida.";
            return false;
        }

        if (parsed.Scheme is not ("http" or "https"))
        {
            reason = "Solo se permiten esquemas http y https.";
            return false;
        }

        if (!string.IsNullOrEmpty(parsed.UserInfo))
        {
            reason = "No se permiten credenciales en la URL.";
            return false;
        }

        if (parsed.Port is not (80 or 443))
        {
            reason = "Solo se permiten los puertos 80 y 443.";
            return false;
        }

        var host = parsed.DnsSafeHost;
        if (IsBlockedHostName(host))
        {
            reason = "Host bloqueado por política anti-SSRF.";
            return false;
        }

        if (IPAddress.TryParse(host, out var literalIp) && IsBlockedIpAddress(literalIp))
        {
            reason = "Dirección IP no pública bloqueada por política anti-SSRF.";
            return false;
        }

        uri = parsed;
        return true;
    }

    public static bool IsBlockedHostName(string? rawHost)
    {
        if (string.IsNullOrWhiteSpace(rawHost))
        {
            return true;
        }

        var host = rawHost.Trim().Trim('[', ']').TrimEnd('.').ToLowerInvariant();
        if (host.Length == 0)
        {
            return true;
        }

        if (BlockedExactHosts.Contains(host, StringComparer.Ordinal))
        {
            return true;
        }

        return BlockedHostSuffixes.Any(suffix => host.EndsWith(suffix, StringComparison.Ordinal));
    }

    public static bool IsBlockedIpAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (IPAddress.IsLoopback(address))
        {
            return true;
        }

        var bytes = address.GetAddressBytes();

        return bytes.Length switch
        {
            4 => IsBlockedIpv4(bytes),
            16 => IsBlockedIpv6(bytes),
            _ => true
        };
    }

    public static async Task<IPAddress[]> ResolveAndValidateAsync(
        string host,
        CancellationToken cancellationToken)
    {
        if (IsBlockedHostName(host))
        {
            throw new SsrfBlockedException("Host bloqueado por política anti-SSRF.");
        }

        if (IPAddress.TryParse(host.Trim().Trim('[', ']'), out var literalIp))
        {
            if (IsBlockedIpAddress(literalIp))
            {
                throw new SsrfBlockedException("IP literal bloqueada por política anti-SSRF.");
            }

            return [literalIp];
        }

        var addresses = await Dns.GetHostAddressesAsync(host, cancellationToken);
        if (addresses.Length == 0)
        {
            throw new SsrfBlockedException("El dominio no resolvió direcciones IP.");
        }

        // Validamos TODAS las IPs antes de abrir el socket para frenar respuestas mixtas o rebinding.
        foreach (var address in addresses)
        {
            if (IsBlockedIpAddress(address))
            {
                throw new SsrfBlockedException("El dominio resolvió a una dirección IP no pública.");
            }
        }

        return addresses;
    }

    private static bool IsBlockedIpv4(byte[] b)
    {
        // 0.0.0.0/8 (this network)
        if (b[0] == 0)
            return true;

        // 10.0.0.0/8 (RFC 1918)
        if (b[0] == 10)
            return true;

        // 100.64.0.0/10 (CGNAT, RFC 6598)
        if (b[0] == 100 && b[1] is >= 64 and <= 127)
            return true;

        // 127.0.0.0/8 (loopback)
        if (b[0] == 127)
            return true;

        // 169.254.0.0/16 (link-local y metadata cloud AWS/GCP/Azure)
        if (b[0] == 169 && b[1] == 254)
            return true;

        // 172.16.0.0/12 (RFC 1918)
        if (b[0] == 172 && b[1] is >= 16 and <= 31)
            return true;

        // 192.0.0.0/24 (IETF) y 192.0.2.0/24 (TEST-NET-1)
        if (b[0] == 192 && b[1] == 0 && b[2] is 0 or 2)
            return true;

        // 192.168.0.0/16 (RFC 1918)
        if (b[0] == 192 && b[1] == 168)
            return true;

        // 198.18.0.0/15 (benchmarking) y 198.51.100.0/24 (TEST-NET-2)
        if (b[0] == 198 && (b[1] is 18 or 19 || (b[1] == 51 && b[2] == 100)))
            return true;

        // 203.0.113.0/24 (TEST-NET-3)
        if (b[0] == 203 && b[1] == 0 && b[2] == 113)
            return true;

        // 224.0.0.0/4 (multicast) y 240.0.0.0/4 (reservado + broadcast 255.255.255.255)
        if (b[0] >= 224)
            return true;

        return false;
    }

    private static bool IsBlockedIpv6(byte[] b)
    {
        // ::/96 (unspecified ::, loopback ::1 y legacy IPv4-compatible)
        if (AreAllZero(b.AsSpan(0, 12)))
            return true;

        // fc00::/7 (Unique Local Address)
        if ((b[0] & 0xFE) == 0xFC)
            return true;

        // fe80::/10 (link-local) y fec0::/10 (site-local)
        if (b[0] == 0xFE && (b[1] & 0xC0) is 0x80 or 0xC0)
            return true;

        // ff00::/8 (multicast)
        if (b[0] == 0xFF)
            return true;

        // 100::/64 (discard-only, RFC 6666)
        if (b[0] == 0x01 && b[1] == 0x00 && AreAllZero(b.AsSpan(2, 6)))
            return true;

        // 2002::/16 (6to4)
        if (b[0] == 0x20 && b[1] == 0x02)
            return true;

        // 2001::/32 (Teredo) y 2001:db8::/32 (documentación)
        if (b[0] == 0x20 && b[1] == 0x01 && ((b[2] == 0x00 && b[3] == 0x00) || (b[2] == 0x0D && b[3] == 0xB8)))
            return true;

        // 64:ff9b::/96 y 64:ff9b:1::/48 (NAT64, pueden encapsular IPv4 privadas)
        if (b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xFF && b[3] == 0x9B
            && ((b[4] == 0x00 && b[5] == 0x01) || AreAllZero(b.AsSpan(4, 8))))
        {
            return true;
        }

        return false;
    }

    private static bool AreAllZero(ReadOnlySpan<byte> bytes)
    {
        foreach (var value in bytes)
        {
            if (value != 0)
            {
                return false;
            }
        }

        return true;
    }
}