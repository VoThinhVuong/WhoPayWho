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
        await db.Database.MigrateAsync("20261225133415_AllowDuplicateGroupNames");
        var snapshot = """
            {"preview":{"includedEventIds":[60],"transfers":[{"fromId":50,"toId":40,"amount":12.34}]},
             "events":[{"id":60,"title":"Legacy","participants":[{"memberId":50,"coveredBy":40}]}],
             "explanations":[{"member":{"id":40,"name":"Alice"}}],
             "obligations":[{"id":1,"eventId":60}],"evidence":[{"id":1,"legs":[{"obligationId":1,"transferId":1}]}]}
            """;
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE groups SET latest_settlement = {snapshot}::jsonb, settled_at = NOW()");
        await db.Database.MigrateAsync();
        var auth = new AuthService(db, hasher);
        var account = await auth.LoginAsync(new Credentials { Username = "alice", Password = password }, default);
        Assert.Equal(new AccountResponse(Legacy(1, 10), "Alice", "Registered", true), account);
        var bob = await db.Users.SingleAsync(u => u.Id == Legacy(1, 20));
        Assert.Equal("Placeholder", bob.Kind);
        Assert.Null(bob.Login);
        Assert.Null(bob.PasswordHash);
        Assert.False(await db.GuestSessions.AnyAsync());
        var group = await db.Groups.Include(g => g.Memberships).SingleAsync(g => g.Id == Legacy(5, 30));
        using var converted = System.Text.Json.JsonDocument.Parse(group.LatestSettlement!);
        var saved = converted.RootElement;
        Assert.Equal(Legacy(2, 60), saved.GetProperty("preview").GetProperty("includedEventIds")[0].GetGuid());
        Assert.Equal(Legacy(3, 40), saved.GetProperty("events")[0].GetProperty("participants")[0].GetProperty("coveredBy").GetGuid());
        Assert.Equal(12.34m, saved.GetProperty("preview").GetProperty("transfers")[0].GetProperty("amount").GetDecimal());
        Assert.Equal(WhoPayWho.Core.CalculationId.Transfer(1),
            saved.GetProperty("evidence")[0].GetProperty("legs")[0].GetProperty("transferId").GetGuid());
        Assert.Null(group.CreatorUserId);
        Assert.True(group.RequiresReconciliation);
        Assert.NotNull(group.CurrencyLockedAt);
        Assert.All(group.Memberships, m => Assert.NotNull(m.FirstFinancialUseAt));
        Assert.Equal(5.67m, (await db.Settlements.SingleAsync()).Amount);
        var original = await db.Events.SingleAsync();
        Assert.False(original.IsAccountedFor);
        Assert.Equal(12.34m, original.Total);
        Assert.Equal([(Legacy(3, 40), Legacy(1, 10)), (Legacy(3, 50), Legacy(1, 20))], group.Memberships.OrderBy(m => m.Id).Select(m => (m.Id, m.UserId)));

    }

    private static Guid Legacy(int kind, int id) => Guid.Parse($"00000000-0000-8000-800{kind}-{id:x12}");
}
