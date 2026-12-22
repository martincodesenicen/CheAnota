namespace CheAnota.Api.Domain.Entities;

public sealed class Tag
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = string.Empty;

    public ICollection<InboxItem> Items { get; set; } = [];
}