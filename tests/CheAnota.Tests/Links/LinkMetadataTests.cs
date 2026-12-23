using System.Net;
using System.Text;
using CheAnota.Api.Integrations.Links;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace CheAnota.Tests.Links;

public sealed class LinkMetadataTests
{
    private sealed class SequenceHttpHandler(
        params Func<HttpRequestMessage, HttpResponseMessage>[] responses) : HttpMessageHandler
    {
        private int _index;
        public List<Uri?> RequestedUris { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            RequestedUris.Add(request.RequestUri);
            var handler = responses[_index++];
            return Task.FromResult(handler(request));
        }
    }

    [Theory]
    [InlineData("http://127.0.0.1/", false)]
    [InlineData("http://127.0.0.1:8080/secret", false)]
    [InlineData("http://localhost/admin", false)]
    [InlineData("http://localhost./admin", false)]
    [InlineData("http://api.internal/health", false)]
    [InlineData("http://metadata.google.internal/computeMetadata/v1/", false)]
    [InlineData("http://169.254.169.254/latest/meta-data/", false)]
    [InlineData("http://10.0.0.1/", false)]
    [InlineData("http://172.16.0.1/", false)]
    [InlineData("http://172.31.255.255/", false)]
    [InlineData("http://192.168.1.1/", false)]
    [InlineData("http://100.64.0.1/", false)]
    [InlineData("http://0.0.0.0/", false)]
    [InlineData("http://[::1]/", false)]
    [InlineData("http://[::ffff:127.0.0.1]/", false)]
    [InlineData("http://[::ffff:169.254.169.254]/", false)]
    [InlineData("http://[fc00::1]/", false)]
    [InlineData("http://[fe80::1]/", false)]
    [InlineData("file:///etc/passwd", false)]
    [InlineData("ftp://example.com/file", false)]
    [InlineData("https://user:pass@example.com/", false)]
    [InlineData("https://example.com:8443/", false)]
    [InlineData("https://93.184.216.34/", true)]
    [InlineData("https://172.32.0.1/", true)]
    [InlineData("https://example.com/articulo", true)]
    public void TryValidateUri_BlocksUnsafeTargetsAndAllowsPublicHttpUrls(
        string url,
        bool expectedAllowed)
    {
        var allowed = UrlSafetyGuard.TryValidateUri(url, out var parsed, out _);

        Assert.Equal(expectedAllowed, allowed);
        Assert.Equal(expectedAllowed, parsed is not null);
    }

    [Fact]
    public void HtmlMetadataParser_PrefersOpenGraphAndDecodesEntities()
    {
        const string html = """
            <!doctype html>
            <html>
              <head>
                <title>Fallback   Title</title>
                <meta property="og:title" content="Cerati &amp; Soda Stereo — &quot;Bocanada&quot;" />
                <meta name='description' content='Reseña clásica del disco&#39;99' />
                <meta content="Descripción OpenGraph más limpia" property="og:description" />
              </head>
              <body></body>
            </html>
            """;

        var metadata = HtmlMetadataParser.Parse(html);

        Assert.NotNull(metadata);
        Assert.Equal("Cerati & Soda Stereo — \"Bocanada\"", metadata.Title);
        Assert.Equal("Descripción OpenGraph más limpia", metadata.Description);
    }

    [Fact]
    public async Task FetchAsync_RedirectToMetadataEndpoint_IsBlockedOnSecondHop()
    {
        var handler = new SequenceHttpHandler(
            _ => Redirect(HttpStatusCode.Found, "http://169.254.169.254/latest/meta-data/"),
            _ => HtmlResponse("<title>NO DEBERIA LLAMARSE</title>"));

        var fetcher = CreateFetcher(handler);

        var result = await fetcher.FetchAsync("https://public.example/short", CancellationToken.None);

        Assert.Null(result);
        Assert.Single(handler.RequestedUris);
    }

    [Fact]
    public async Task FetchAsync_RelativeRedirect_FollowsAndParsesMetadata()
    {
        var handler = new SequenceHttpHandler(
            _ => Redirect(HttpStatusCode.MovedPermanently, "/post-real"),
            _ => HtmlResponse("<html><head><title>Artículo real</title><meta name=\"description\" content=\"Resumen\"></head></html>"));

        var fetcher = CreateFetcher(handler);

        var result = await fetcher.FetchAsync("https://public.example/old", CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal("Artículo real", result.Title);
        Assert.Equal("Resumen", result.Description);
        Assert.Equal(2, handler.RequestedUris.Count);
        Assert.Equal("https://public.example/post-real", handler.RequestedUris[1]!.AbsoluteUri);
    }

    [Fact]
    public async Task FetchAsync_TooManyRedirects_StopsAtConfiguredLimit()
    {
        var handler = new SequenceHttpHandler(
            _ => Redirect(HttpStatusCode.Found, "https://public.example/1"),
            _ => Redirect(HttpStatusCode.Found, "https://public.example/2"),
            _ => Redirect(HttpStatusCode.Found, "https://public.example/3"));

        var fetcher = CreateFetcher(handler, maxRedirects: 2);

        var result = await fetcher.FetchAsync("https://public.example/0", CancellationToken.None);

        Assert.Null(result);
        Assert.Equal(3, handler.RequestedUris.Count);
    }

    [Fact]
    public async Task FetchAsync_NonHtmlContentType_ReturnsNull()
    {
        var handler = new SequenceHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent([1, 2, 3])
            {
                Headers = { ContentType = new("application/pdf") }
            }
        });

        var fetcher = CreateFetcher(handler);

        var result = await fetcher.FetchAsync("https://public.example/archivo.pdf", CancellationToken.None);

        Assert.Null(result);
    }

    [Fact]
    public async Task FetchAsync_OversizedHtmlResponse_ReadsBoundedPrefixAndStillParsesHead()
    {
        var hugeHtml = "<html><head><title>Nota grande</title></head><body>"
                       + new string('x', 100_000)
                       + "</body></html>";

        var handler = new SequenceHttpHandler(_ => HtmlResponse(hugeHtml));
        var fetcher = CreateFetcher(handler, maxBytes: 4096);

        var result = await fetcher.FetchAsync("https://public.example/largo", CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal("Nota grande", result.Title);
    }

    private static SafeLinkMetadataFetcher CreateFetcher(
        HttpMessageHandler handler,
        int maxRedirects = 3,
        int maxBytes = 65_536)
    {
        var httpClient = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        return new SafeLinkMetadataFetcher(
            httpClient,
            Options.Create(new LinkMetadataOptions
            {
                Enabled = true,
                TimeoutSeconds = 4,
                MaxBytes = maxBytes,
                MaxRedirects = maxRedirects
            }),
            NullLogger<SafeLinkMetadataFetcher>.Instance);
    }

    private static HttpResponseMessage Redirect(HttpStatusCode code, string location)
    {
        var response = new HttpResponseMessage(code);
        response.Headers.Location = new Uri(location, UriKind.RelativeOrAbsolute);
        return response;
    }

    private static HttpResponseMessage HtmlResponse(string html) =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(html, Encoding.UTF8, "text/html")
        };
}