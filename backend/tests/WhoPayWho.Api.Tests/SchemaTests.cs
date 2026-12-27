using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Tests;

public class SchemaTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public void Migrations_match_the_model()
    {
        using var db = postgres.NewContext();

        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public async Task An_event_and_a_repayment_survive_a_round_trip()
    {
        var group = await SaveGroup("An", "Binh");
        var (an, binh) = (group.Memberships[0].Id, group.Memberships[1].Id);

        await using (var db = postgres.NewContext())
        {
            db.Events.Add(new EventRow
            {
                GroupId = group.Id,
                Title = "Dinner",
                Date = new DateOnly(2026, 12, 17),
                Total = 107.91m,
                Split = SplitMethod.Itemized,
                Subtotal = 90m,
                Payments = [new() { MembershipId = an, Amount = 107.91m }],
                Participants = [new() { MembershipId = binh, CoveredById = an }],
                Items = [new() { MembershipId = binh, Amount = 15.50m, Label = "beer" }],
            });
            db.Settlements.Add(new SettlementRow
            {
                GroupId = group.Id,
                FromMembershipId = binh,
                ToMembershipId = an,
                Amount = 0.01m,
                Date = new DateOnly(2026, 12, 18),
            });
            await db.SaveChangesAsync();
        }

        await using var fresh = postgres.NewContext();
        var outingEvent = await fresh.Events
            .Include(e => e.Payments).Include(e => e.Participants).Include(e => e.Items)
            .SingleAsync(e => e.GroupId == group.Id);

        Assert.Equal(107.91m, outingEvent.Total);
        Assert.Equal(SplitMethod.Itemized, outingEvent.Split);
        Assert.Equal(107.91m, Assert.Single(outingEvent.Payments).Amount);
        Assert.Equal(an, Assert.Single(outingEvent.Participants).CoveredById);
        Assert.Equal(15.50m, Assert.Single(outingEvent.Items).Amount);
        Assert.Equal(0.01m, (await fresh.Settlements.SingleAsync(s => s.GroupId == group.Id)).Amount);
    }

    [Fact]
    public async Task Member_names_are_unique_in_a_group_ignoring_case()
    {
        await SaveGroup("An");
        await SaveGroup("An"); // The same name in another group is fine.
        await Rejects(PostgresErrorCodes.UniqueViolation, () => SaveGroup("Binh", "binh"));
    }

    [Fact]
    public async Task A_member_cannot_cover_themselves()
    {
        var group = await SaveGroup("An");
        var an = group.Memberships[0].Id;

        await Rejects(PostgresErrorCodes.CheckViolation, async () =>
        {
            await using var db = postgres.NewContext();
            var outingEvent = NewEvent(group.Id, an);
            outingEvent.Participants = [new() { MembershipId = an, CoveredById = an }];
            db.Events.Add(outingEvent);
            await db.SaveChangesAsync();
        });
    }

    [Fact]
    public async Task A_member_with_an_event_cannot_be_deleted()
    {
        var group = await SaveGroup("An");
        var an = group.Memberships[0].Id;
        await using var db = postgres.NewContext();
        db.Events.Add(NewEvent(group.Id, an));
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<PostgresException>(() =>
            db.Memberships.Where(m => m.Id == an).ExecuteDeleteAsync());

        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, error.SqlState);
    }

    private async Task<GroupRow> SaveGroup(params string[] names)
    {
        await using var db = postgres.NewContext();
        var group = new GroupRow
        {
            Name = $"Trip {Guid.NewGuid()}",
            Memberships = [.. names.Select(n => new MembershipRow { Name = n, User = new UserRow { Name = n } })],
        };
        db.Groups.Add(group);
        await db.SaveChangesAsync();
        return group;
    }

    private static EventRow NewEvent(Guid groupId, Guid payerId) => new()
    {
        GroupId = groupId,
        Title = "Taxi",
        Total = 10m,
        Payments = [new() { MembershipId = payerId, Amount = 10m }],
    };

    private static async Task Rejects(string sqlState, Func<Task> save)
    {
        var error = await Assert.ThrowsAsync<DbUpdateException>(save);
        Assert.Equal(sqlState, Assert.IsType<PostgresException>(error.InnerException).SqlState);
    }
}
