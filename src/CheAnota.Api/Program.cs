using System.Text;
using System.Text.Json.Serialization;
using CheAnota.Api.Common.Auth;
using CheAnota.Api.Common.Errors;
using CheAnota.Api.Common.OpenApi;
using CheAnota.Api.Data;
using CheAnota.Api.Domain.Enums;
using CheAnota.Api.Features.Auth;
using CheAnota.Api.Features.Health;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;
using CheAnota.Api.Features.Inbox;
using CheAnota.Api.Features.Tags;
using CheAnota.Api.Features.Rules;
using CheAnota.Api.Integrations.Ai;
using Google.GenAI;
using Microsoft.Extensions.AI;
using CheAnota.Api.Features.Reminders;
using CheAnota.Api.Integrations.Notifications;
using CheAnota.Api.Integrations.Links;

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

// JSON: serializar enums como texto legible ("User", "Admin", etc.)
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

// Errores estándar RFC 9457 (ProblemDetails)
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

// Base de datos (Supabase Transaction pooler)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Falta 'ConnectionStrings:DefaultConnection' (Transaction pooler puerto 6543).");

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(connectionString));

// Validación y utilidades
builder.Services.AddValidatorsFromAssemblyContaining<Program>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswordHasher, PasswordHasherService>();
builder.Services.AddSingleton<ITokenProvider, JwtTokenProvider>();

// Integración de IA (Google Gemini vía Microsoft.Extensions.AI)
builder.Services.AddOptions<AiOptions>()
    .BindConfiguration(AiOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

var aiOptions = builder.Configuration.GetSection(AiOptions.SectionName).Get<AiOptions>()
    ?? new AiOptions();

if (!string.IsNullOrWhiteSpace(aiOptions.ApiKey))
{
    builder.Services.AddChatClient(
        new Client(apiKey: aiOptions.ApiKey).AsIChatClient(aiOptions.Model));
}
else
{
    builder.Services.AddSingleton<IChatClient, DisabledChatClient>();
}

builder.Services.AddScoped<IInboxClassifier, InboxClassifier>();

// Notificaciones y recordatorios diarios
builder.Services.AddOptions<NotificationOptions>()
    .BindConfiguration(NotificationOptions.SectionName);

var notificationOptions = builder.Configuration
    .GetSection(NotificationOptions.SectionName)
    .Get<NotificationOptions>() ?? new NotificationOptions();

if (notificationOptions.Provider.Equals("Discord", StringComparison.OrdinalIgnoreCase)
    && Uri.TryCreate(notificationOptions.DiscordWebhookUrl, UriKind.Absolute, out var discordUri)
    && discordUri.Scheme == "https")
{
    builder.Services.AddHttpClient<INotificationSender, DiscordNotificationSender>(client =>
    {
        client.Timeout = TimeSpan.FromSeconds(10);
    });
}
else if (notificationOptions.Provider.Equals("Telegram", StringComparison.OrdinalIgnoreCase)
         && !string.IsNullOrWhiteSpace(notificationOptions.TelegramBotToken)
         && !string.IsNullOrWhiteSpace(notificationOptions.TelegramChatId))
{
    builder.Services.AddHttpClient<INotificationSender, TelegramNotificationSender>(client =>
    {
        client.Timeout = TimeSpan.FromSeconds(10);
    });
}
else
{
    builder.Services.AddSingleton<INotificationSender, DisabledNotificationSender>();
}

builder.Services.AddScoped<ReminderRunner>();

// Fetch opcional de metadatos de URLs con protección anti-SSRF
builder.Services.AddOptions<LinkMetadataOptions>()
    .BindConfiguration(LinkMetadataOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.AddHttpClient<ILinkMetadataFetcher, SafeLinkMetadataFetcher>(client =>
{
    // El timeout total (incluyendo DNS, redirects y lectura del body) lo maneja el CTS interno.
    client.Timeout = Timeout.InfiniteTimeSpan;
})
.ConfigurePrimaryHttpMessageHandler(() => SafeLinkMetadataFetcher.CreateSafeHandler());

// Configuración JWT con validación fail-fast al arrancar
builder.Services.AddOptions<JwtOptions>()
    .BindConfiguration(JwtOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
    ?? throw new InvalidOperationException("Falta la sección de configuración 'Jwt'.");

if (string.IsNullOrWhiteSpace(jwtOptions.SigningKey) || jwtOptions.SigningKey.Length < 32)
{
    throw new InvalidOperationException(
        "Falta 'Jwt:SigningKey' o tiene menos de 32 caracteres (User Secrets / Environment Variables).");
}

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        // Conserva los nombres estándar JWT ("sub", "email", "role") sin mapearlos a URIs legacy
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = JwtRegisteredClaimNames.Sub,
            RoleClaimType = "role"
        };
    });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy(AuthorizationPolicies.AdminOnly, policy =>
        policy.RequireRole(nameof(UserRole.Admin)));

// OpenAPI 3.1 + esquema Bearer
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer<BearerSecuritySchemeTransformer>();
    options.AddOperationTransformer<AuthorizeOperationTransformer>();
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference(options =>
    {
        options
            .AddPreferredSecuritySchemes(JwtBearerDefaults.AuthenticationScheme)
            .AddHttpAuthentication(JwtBearerDefaults.AuthenticationScheme, auth =>
            {
                auth.Token = string.Empty;
            })
            .EnablePersistentAuthentication();
    });
}

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Request.Path.StartsWithSegments("/assets"))
        {
            // Vite pone hash en los archivos de /assets
            ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        }
        else if (ctx.File.Name.Equals("index.html", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers.CacheControl = "no-cache";
        }
    }
});

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthEndpoints();
app.MapAuthEndpoints();
app.MapInboxEndpoints();
app.MapTagEndpoints();
app.MapRuleEndpoints();
app.MapReminderEndpoints();

app.MapFallback(async context =>
{
    if (context.Request.Path.StartsWithSegments("/api") ||
        context.Request.Path.StartsWithSegments("/health") ||
        context.Request.Path.StartsWithSegments("/assets"))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    var env = context.RequestServices.GetRequiredService<IWebHostEnvironment>();
    var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
    var indexPath = Path.Combine(webRoot, "index.html");

    if (!File.Exists(indexPath))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    context.Response.ContentType = "text/html; charset=utf-8";
    context.Response.Headers.CacheControl = "no-cache";
    await context.Response.SendFileAsync(indexPath);
});

app.Run();