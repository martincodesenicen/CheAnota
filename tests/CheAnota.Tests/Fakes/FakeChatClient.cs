using Microsoft.Extensions.AI;

namespace CheAnota.Tests.Fakes;

public sealed class FakeChatClient(
    Func<IEnumerable<ChatMessage>, ChatOptions?, CancellationToken, Task<ChatResponse>> handler)
    : IChatClient
{
    public List<IReadOnlyList<ChatMessage>> RecordedCalls { get; } = [];

    public static FakeChatClient ReturningText(string text) =>
        new((_, _, _) => Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant, text))));

    public static FakeChatClient Throwing(Exception exception) =>
        new((_, _, _) => Task.FromException<ChatResponse>(exception));

    public Task<ChatResponse> GetResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        var snapshot = messages.ToList();
        RecordedCalls.Add(snapshot);
        return handler(snapshot, options, cancellationToken);
    }

    public IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default) =>
        throw new NotSupportedException();

    public object? GetService(Type serviceType, object? serviceKey = null) =>
        serviceType.IsInstanceOfType(this) ? this : null;

    public void Dispose()
    {
    }
}