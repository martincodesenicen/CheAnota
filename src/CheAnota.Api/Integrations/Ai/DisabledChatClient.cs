using Microsoft.Extensions.AI;

namespace CheAnota.Api.Integrations.Ai;

public sealed class AiNotConfiguredException()
    : InvalidOperationException("El cliente de IA no está configurado (falta Ai:ApiKey).");

public sealed class DisabledChatClient : IChatClient
{
    public Task<ChatResponse> GetResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default) =>
        throw new AiNotConfiguredException();

    public IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default) =>
        throw new AiNotConfiguredException();

    public object? GetService(Type serviceType, object? serviceKey = null) =>
        serviceType.IsInstanceOfType(this) ? this : null;

    public void Dispose()
    {
    }
}