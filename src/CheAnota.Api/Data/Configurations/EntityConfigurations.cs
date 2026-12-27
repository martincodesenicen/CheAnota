using CheAnota.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CheAnota.Api.Data.Configurations;

public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("Users");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Email).HasMaxLength(256).IsRequired();
        builder.Property(x => x.PasswordHash).HasMaxLength(512).IsRequired();
        builder.Property(x => x.Role).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.TimeZoneId).HasMaxLength(100).IsRequired();

        builder.HasIndex(x => x.Email).IsUnique();
    }
}

public sealed class InboxItemConfiguration : IEntityTypeConfiguration<InboxItem>
{
    public void Configure(EntityTypeBuilder<InboxItem> builder)
    {
        builder.ToTable("InboxItems");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.RawContent).HasMaxLength(4000).IsRequired();
        builder.Property(x => x.Url).HasMaxLength(2048);
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Summary).HasMaxLength(1000);
        builder.Property(x => x.ListName).HasMaxLength(100);

        builder.Property(x => x.Type).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.ClassificationStatus).HasConversion<string>().HasMaxLength(32).IsRequired();

        builder.HasOne(x => x.User)
            .WithMany(u => u.InboxItems)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Tags)
            .WithMany(t => t.Items)
            .UsingEntity(j => j.ToTable("InboxItemTags"));

        builder.HasIndex(x => new { x.UserId, x.Status, x.DueDateUtc });
        builder.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
    }
}

public sealed class TagConfiguration : IEntityTypeConfiguration<Tag>
{
    public void Configure(EntityTypeBuilder<Tag> builder)
    {
        builder.ToTable("Tags");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Name).HasMaxLength(64).IsRequired();

        builder.HasOne(x => x.User)
            .WithMany(u => u.Tags)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(x => new { x.UserId, x.Name }).IsUnique();
    }
}

public sealed class RuleConfiguration : IEntityTypeConfiguration<Rule>
{
    public void Configure(EntityTypeBuilder<Rule> builder)
    {
        builder.ToTable("Rules");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Name).HasMaxLength(120).IsRequired();
        builder.Property(x => x.MatchField).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.MatchPattern).HasMaxLength(200).IsRequired();
        builder.Property(x => x.OverrideType).HasConversion<string>().HasMaxLength(32);
        builder.Property(x => x.AssignTagName).HasMaxLength(64);
        builder.Property(x => x.AssignListName).HasMaxLength(100);

        builder.HasOne(x => x.User)
            .WithMany(u => u.Rules)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(x => new { x.UserId, x.IsEnabled, x.Priority });
    }
}

public sealed class ReminderLogConfiguration : IEntityTypeConfiguration<ReminderLog>
{
    public void Configure(EntityTypeBuilder<ReminderLog> builder)
    {
        builder.ToTable("ReminderLogs");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Channel).HasMaxLength(50).IsRequired();

        builder.HasOne(x => x.User)
            .WithMany(u => u.ReminderLogs)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.InboxItem)
            .WithMany(i => i.ReminderLogs)
            .HasForeignKey(x => x.InboxItemId)
            .OnDelete(DeleteBehavior.Cascade);

        // Garantiza idempotencia real a nivel PostgreSQL: 1 recordatorio por ítem por día.
        builder.HasIndex(x => new { x.InboxItemId, x.ReminderDate }).IsUnique();
    }
}

public sealed class UserNotificationChannelConfiguration : IEntityTypeConfiguration<UserNotificationChannel>
{
    public void Configure(EntityTypeBuilder<UserNotificationChannel> builder)
    {
        builder.ToTable("UserNotificationChannels");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Channel).HasMaxLength(50).IsRequired();
        builder.Property(x => x.ExternalChatId).HasMaxLength(64).IsRequired();
        builder.Property(x => x.ExternalUsername).HasMaxLength(64);

        builder.HasOne(x => x.User)
            .WithMany(u => u.NotificationChannels)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // Un canal de cada tipo por usuario y un usuario activo por chat externo.
        builder.HasIndex(x => new { x.UserId, x.Channel }).IsUnique();
        builder.HasIndex(x => new { x.Channel, x.ExternalChatId }).IsUnique();
    }
}

public sealed class TelegramLinkTokenConfiguration : IEntityTypeConfiguration<TelegramLinkToken>
{
    public void Configure(EntityTypeBuilder<TelegramLinkToken> builder)
    {
        builder.ToTable("TelegramLinkTokens");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();

        builder.HasOne(x => x.User)
            .WithMany(u => u.TelegramLinkTokens)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(x => x.TokenHash).IsUnique();
        builder.HasIndex(x => new { x.UserId, x.ExpiresAtUtc });
    }
}