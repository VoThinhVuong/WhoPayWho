using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.ValueGeneration;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    private const string IgnoreCase = "ignore_case";

    public DbSet<GuestSessionRow> GuestSessions => Set<GuestSessionRow>();
    public DbSet<ExternalLoginRow> ExternalLogins => Set<ExternalLoginRow>();
    public DbSet<MembershipClaimRow> MembershipClaims => Set<MembershipClaimRow>();
    public DbSet<UserRow> Users => Set<UserRow>();
    public DbSet<GroupRow> Groups => Set<GroupRow>();
    public DbSet<MembershipRow> Memberships => Set<MembershipRow>();
    public DbSet<EventRow> Events => Set<EventRow>();
    public DbSet<EventPaymentRow> EventPayments => Set<EventPaymentRow>();
    public DbSet<EventParticipantRow> EventParticipants => Set<EventParticipantRow>();
    public DbSet<EventItemRow> EventItems => Set<EventItemRow>();
    public DbSet<SettlementRow> Settlements => Set<SettlementRow>();

    protected override void OnConfiguring(DbContextOptionsBuilder builder) => builder.UseSnakeCaseNamingConvention();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        builder.Properties<decimal>().HavePrecision(18, 2);
        builder.Properties<SplitMethod>().HaveConversion<string>();
        builder.Properties<Currency>().HaveConversion<string>();
        builder.Properties<SettlementMode>().HaveConversion<string>();
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        // Makes "An" and "an" equal, so unique indexes ignore case.
        model.HasCollation(IgnoreCase, locale: "und-u-ks-level2", provider: "icu", deterministic: false);

        model.Entity<UserRow>().HasIndex(u => u.Email).IsUnique();
        model.Entity<UserRow>().Property(u => u.Email).IsConcurrencyToken();
        model.Entity<UserRow>().Property(u => u.SecurityStamp).IsConcurrencyToken();
        model.Entity<EmailCode>().HasIndex(c => c.Digest).IsUnique();
        model.Entity<UserRow>().HasIndex(u => u.Login).IsUnique();

        model.Entity<UserRow>().Property(u => u.Kind).IsConcurrencyToken();
        model.Entity<GuestSessionRow>(session =>
        {
            session.HasIndex(s => s.TokenHash).IsUnique();
            session.HasOne<UserRow>().WithMany().HasForeignKey(s => s.UserId);
        });
        model.Entity<ExternalLoginRow>(login =>
        {
            login.HasIndex(l => new { l.Issuer, l.Subject }).IsUnique();
            login.HasOne(l => l.User).WithMany().HasForeignKey(l => l.UserId);
        });
        model.Entity<MembershipClaimRow>(claim =>
        {
            claim.HasIndex(c => c.TokenHash).IsUnique();
            claim.HasIndex(c => c.MembershipId).IsUnique()
                .HasFilter("revoked_at IS NULL AND consumed_at IS NULL");
            claim.HasOne<MembershipRow>().WithMany().HasForeignKey(c => c.MembershipId);
            claim.HasOne<UserRow>().WithMany().HasForeignKey(c => c.IssuedByUserId).OnDelete(DeleteBehavior.Restrict);
            claim.HasOne<UserRow>().WithMany().HasForeignKey(c => c.ExpectedUserId).OnDelete(DeleteBehavior.Restrict);
            claim.HasOne<UserRow>().WithMany().HasForeignKey(c => c.ConsumedByUserId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<GroupRow>().HasOne<UserRow>().WithMany().HasForeignKey(g => g.CreatorUserId)
            .OnDelete(DeleteBehavior.Restrict);

        model.Entity<GroupRow>(group =>
        {
            group.Property(g => g.ExchangeRates).HasColumnType("jsonb");
            group.Property(g => g.LatestSettlement).HasColumnType("jsonb");
            group.Property(g => g.Name).UseCollation(IgnoreCase);
            // Explicit, because EF would expect "GroupRowId" and silently add that as a second column.
            group.HasMany(g => g.Memberships).WithOne().HasForeignKey(m => m.GroupId);
            group.HasMany(g => g.Events).WithOne().HasForeignKey(e => e.GroupId);
            group.HasMany(g => g.Settlements).WithOne().HasForeignKey(s => s.GroupId);
        });

        model.Entity<MembershipRow>(membership =>
        {
            membership.Property(m => m.Name).UseCollation(IgnoreCase);
            membership.HasIndex(m => new { m.GroupId, m.Name }).IsUnique();
            membership.HasIndex(m => new { m.GroupId, m.UserId }).IsUnique();
            membership.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.NoAction);
        });

        model.Entity<EventRow>(outingEvent =>
        {
            outingEvent.Property(e => e.CurrencyConversion).HasColumnType("jsonb");
            outingEvent.HasMany(e => e.Payments).WithOne().HasForeignKey(p => p.EventId);
            outingEvent.HasMany(e => e.Participants).WithOne().HasForeignKey(s => s.EventId);
            outingEvent.HasMany(e => e.Items).WithOne().HasForeignKey(i => i.EventId);
            outingEvent.Property(e => e.IsAccountedFor).HasDefaultValue(false);
            outingEvent.ToTable(t => t.HasCheckConstraint("ck_events_total", "total <> 0"));
        });

        // NoAction: a member who appears in an event or settlement cannot be deleted.
        model.Entity<EventPaymentRow>(payment =>
        {
            payment.HasKey(p => new { p.EventId, p.MembershipId });
            payment.HasOne<MembershipRow>().WithMany().HasForeignKey(p => p.MembershipId).OnDelete(DeleteBehavior.NoAction);
        });

        model.Entity<EventParticipantRow>(share =>
        {
            share.HasKey(s => new { s.EventId, s.MembershipId });
            share.HasOne<MembershipRow>().WithMany().HasForeignKey(s => s.MembershipId).OnDelete(DeleteBehavior.NoAction);
            share.HasOne<MembershipRow>().WithMany().HasForeignKey(s => s.CoveredById).OnDelete(DeleteBehavior.NoAction);
            share.ToTable(t => t.HasCheckConstraint("ck_event_participants_covered_by", "covered_by_id <> membership_id"));
        });

        model.Entity<EventItemRow>(item =>
        {
            item.HasOne<MembershipRow>().WithMany().HasForeignKey(i => i.MembershipId).OnDelete(DeleteBehavior.NoAction);
            item.ToTable(t => t.HasCheckConstraint("ck_event_items_amount", "amount > 0"));
        });

        model.Entity<SettlementRow>(settlement =>
        {
            settlement.HasOne<MembershipRow>().WithMany().HasForeignKey(s => s.FromMembershipId).OnDelete(DeleteBehavior.NoAction);
            settlement.HasOne<MembershipRow>().WithMany().HasForeignKey(s => s.ToMembershipId).OnDelete(DeleteBehavior.NoAction);
            settlement.ToTable(t =>
            {
                t.HasCheckConstraint("ck_settlements_amount", "amount > 0");
                t.HasCheckConstraint("ck_settlements_members", "from_membership_id <> to_membership_id");
            });
        });

        foreach (var entity in model.Model.GetEntityTypes())
            if (entity.FindProperty("Id")?.ClrType == typeof(Guid))
                model.Entity(entity.ClrType).Property<Guid>("Id").HasValueGenerator<OrderedIdGenerator>();
    }

    private sealed class OrderedIdGenerator : ValueGenerator<Guid>
    {
        public override bool GeneratesTemporaryValues => false;
        public override Guid Next(EntityEntry entry) => OrderedId.Next();
    }
}
