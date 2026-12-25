using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Testcontainers.PostgreSql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Tests;

public class GuestMigrationTests
{
    [Fact]
    public async Task Legacy_password_accounts_and_placeholders_survive_without_inventing_a_creator()
    {
        // Start from an empty, private server so the current-schema fixture is never downgraded.
        await using var container = new PostgreSqlBuilder("postgres:18")
            .WithCleanUp(false).WithAutoRemove(true).Build();
        await container.StartAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(container.GetConnectionString()).Options;
        var hasher = new PasswordHasher<UserRow>();
        const string password = "legacy test password";
        var hash = hasher.HashPassword(new UserRow { Name = "Alice" }, password);

        await using (var legacy = new AppDbContext(options))
        {
            await legacy.Database.MigrateAsync("20261223163351_AddUserLogin");
            await legacy.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO users (id, name, login, password_hash) VALUES
                    (10, 'Alice', 'ALICE', {hash}), (20, 'Bob', NULL, NULL);
                INSERT INTO groups (id, name, mode) VALUES (30, 'Trip', 'Simplified');
                INSERT INTO memberships (id, group_id, user_id, name) VALUES
                    (40, 30, 10, 'Alice'), (50, 30, 20, 'Bob');
                INSERT INTO events (id, group_id, title, date, total, split)
                    VALUES (60, 30, 'Legacy', '2026-01-01', 12.34, 'Equal');
                INSERT INTO event_payments (event_id, membership_id, amount) VALUES (60, 40, 12.34);
                INSERT INTO event_participants (event_id, membership_id, value) VALUES (60, 50, 0);
                INSERT INTO settlements (group_id, from_membership_id, to_membership_id, amount, date)
                    VALUES (30, 50, 40, 5.67, '2026-01-02');
                """);
        }

        await using var db = new AppDbContext(options);
        await db.Database.MigrateAsync();
        var auth = new AuthService(db, hasher);
        var account = await auth.LoginAsync(new Credentials { Username = "alice", Password = password }, default);
        Assert.Equal(new AccountResponse(10, "Alice", "Registered"), account);
        var bob = await db.Users.SingleAsync(u => u.Id == 20);
        Assert.Equal("Placeholder", bob.Kind);
        Assert.Null(bob.Login);
        Assert.Null(bob.PasswordHash);
        Assert.False(await db.GuestSessions.AnyAsync());
        var group = await db.Groups.Include(g => g.Memberships).SingleAsync(g => g.Id == 30);
        Assert.Null(group.CreatorUserId);
        Assert.True(group.RequiresReconciliation);
        Assert.NotNull(group.CurrencyLockedAt);
        Assert.All(group.Memberships, m => Assert.NotNull(m.FirstFinancialUseAt));
        Assert.Equal(5.67m, (await db.Settlements.SingleAsync()).Amount);
        var original = await db.Events.SingleAsync();
        Assert.False(original.IsAccountedFor);
        Assert.Equal(12.34m, original.Total);
        Assert.Equal([(40, 10), (50, 20)], group.Memberships.OrderBy(m => m.Id).Select(m => (m.Id, m.UserId)));

        // Recreating the old index must fail safely if two groups now share a name.
        db.Groups.Add(new GroupRow { Name = group.Name });
        await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<PostgresException>(() =>
            db.Database.MigrateAsync("20261225122050_SettlementSnapshots"));
        Assert.Equal(PostgresErrorCodes.UniqueViolation, error.SqlState);
        Assert.Equal(2, await db.Groups.CountAsync());
    }
}
