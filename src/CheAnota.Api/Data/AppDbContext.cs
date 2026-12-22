using CheAnota.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace CheAnota.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<InboxItem> InboxItems => Set<InboxItem>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<Rule> Rules => Set<Rule>();
    public DbSet<ReminderLog> ReminderLogs => Set<ReminderLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}