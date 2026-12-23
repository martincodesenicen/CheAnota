using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Options;

namespace CheAnota.Api.Integrations.Links;

public sealed class SafeLinkMetadataFetcher(
    HttpClient httpClient,
    IOptions<LinkMetadataOptions> options,
    ILogger<SafeLinkMetadataFetcher> logger) : ILinkMetadataFetcher
{
    public static SocketsHttpHandler CreateSafeHandler() =>
        new()
        {
            AllowAutoRedirect = false, // Validamos cada salto 3xx manualmente
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.GZip
                                     | DecompressionMethods.Deflate
                                     | DecompressionMethods.Brotli,
            PooledConnectionLifetime = TimeSpan.FromMinutes(2),
            ConnectCallback = ConnectToValidatedAddressAsync
        };

    public async Task<LinkMetadata?> FetchAsync(string url, CancellationToken cancellationToken)
    {
        var config = options.Value;
        if (!config.Enabled)
        {
            return null;
        }

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(config.TimeoutSeconds));

        var currentUrl = url;
        var currentHostForLog = "unknown";

        try
        {
            for (var hop = 0; hop <= config.MaxRedirects; hop++)
            {
                if (!UrlSafetyGuard.TryValidateUri(currentUrl, out var currentUri, out var reason)
                    || currentUri is null)
                {
                    logger.LogWarning("Blocked link metadata fetch: {Reason}", reason);
                    return null;
                }

                currentHostForLog = currentUri.DnsSafeHost;

                using var request = new HttpRequestMessage(HttpMethod.Get, currentUri);
                request.Headers.Accept.ParseAdd("text/html,application/xhtml+xml;q=0.9");
                request.Headers.AcceptLanguage.ParseAdd("es-AR,es;q=0.9,en;q=0.8");
                request.Headers.UserAgent.ParseAdd("CheAnotaBot/1.0 (+link-preview)");

                using var response = await httpClient.SendAsync(
                    request,
                    HttpCompletionOption.ResponseHeadersRead,
                    timeoutCts.Token);

                if (IsRedirectStatus(response.StatusCode))
                {
                    if (hop == config.MaxRedirects || response.Headers.Location is null)
                    {
                        logger.LogWarning(
                            "Stopped link metadata fetch for {Host}: max redirects reached or missing Location",
                            currentHostForLog);
                        return null;
                    }

                    var location = response.Headers.Location;
                    var nextUri = location.IsAbsoluteUri
                        ? location
                        : new Uri(currentUri, location);

                    currentUrl = nextUri.AbsoluteUri;
                    continue;
                }

                if (!response.IsSuccessStatusCode)
                {
                    logger.LogInformation(
                        "Link metadata fetch for {Host} returned HTTP {StatusCode}",
                        currentHostForLog,
                        (int)response.StatusCode);
                    return null;
                }

                var mediaType = response.Content.Headers.ContentType?.MediaType;
                if (mediaType is null
                    || (!mediaType.Equals("text/html", StringComparison.OrdinalIgnoreCase)
                        && !mediaType.Equals("application/xhtml+xml", StringComparison.OrdinalIgnoreCase)))
                {
                    return null;
                }

                await using var stream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
                var bytes = await ReadPrefixAsync(stream, config.MaxBytes, timeoutCts.Token);
                var encoding = ResolveEncoding(response.Content.Headers.ContentType?.CharSet);
                var html = encoding.GetString(bytes);

                return HtmlMetadataParser.Parse(html);
            }

            return null;
        }
        catch (SsrfBlockedException ex)
        {
            // Logueamos solo el host, no la URL completa (puede contener tokens en query string).
            logger.LogWarning("SSRF guard blocked link metadata fetch for {Host}: {Reason}", currentHostForLog, ex.Message);
            return null;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning("Link metadata fetch for {Host} timed out after {TimeoutSeconds}s", currentHostForLog, config.TimeoutSeconds);
            return null;
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or InvalidOperationException or UriFormatException)
        {
            logger.LogWarning("Link metadata fetch failed for {Host} ({ErrorType})", currentHostForLog, ex.GetType().Name);
            return null;
        }
    }

    private static async ValueTask<Stream> ConnectToValidatedAddressAsync(
        SocketsHttpConnectionContext context,
        CancellationToken cancellationToken)
    {
        if (context.DnsEndPoint.Port is not (80 or 443))
        {
            throw new SsrfBlockedException("Puerto bloqueado por política anti-SSRF.");
        }

        var addresses = await UrlSafetyGuard.ResolveAndValidateAsync(
            context.DnsEndPoint.Host,
            cancellationToken);

        // Priorizamos IPv4 porque muchos contenedores cloud no tienen salida IPv6.
        var orderedAddresses = addresses
            .OrderBy(a => a.AddressFamily == AddressFamily.InterNetwork ? 0 : 1)
            .ToArray();

        Exception? lastError = null;
        foreach (var address in orderedAddresses)
        {
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp)
            {
                NoDelay = true
            };

            try
            {
                await socket.ConnectAsync(address, context.DnsEndPoint.Port, cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (Exception ex) when (ex is SocketException or OperationCanceledException)
            {
                socket.Dispose();
                if (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }

                lastError = ex;
            }
        }

        throw lastError ?? new HttpRequestException("No se pudo conectar a ninguna dirección IP validada.");
    }

    private static bool IsRedirectStatus(HttpStatusCode statusCode) =>
        statusCode is HttpStatusCode.MovedPermanently
            or HttpStatusCode.Found
            or HttpStatusCode.SeeOther
            or HttpStatusCode.TemporaryRedirect
            or HttpStatusCode.PermanentRedirect;

    private static async Task<byte[]> ReadPrefixAsync(
        Stream stream,
        int maxBytes,
        CancellationToken cancellationToken)
    {
        var buffer = new byte[maxBytes];
        var totalRead = 0;

        while (totalRead < maxBytes)
        {
            var read = await stream.ReadAsync(
                buffer.AsMemory(totalRead, maxBytes - totalRead),
                cancellationToken);

            if (read == 0)
            {
                break;
            }

            totalRead += read;
        }

        return totalRead == buffer.Length ? buffer : buffer[..totalRead];
    }

    private static Encoding ResolveEncoding(string? charSet)
    {
        if (string.IsNullOrWhiteSpace(charSet))
        {
            return Encoding.UTF8;
        }

        try
        {
            return Encoding.GetEncoding(charSet.Trim().Trim('"'));
        }
        catch (ArgumentException)
        {
            return Encoding.UTF8;
        }
    }
}