using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class DashboardTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private sealed class QueryCounter : DbCommandInterceptor
    {
        public int Reads { get; set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            Reads++;
            return ValueTask.FromResult(result);
        }
    }

    private WebApplicationFactory<Program> App(QueryCounter counter) =>
        new MailFactory().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString);
            b.ConfigureServices(s => s.ConfigureDbContext<AppDbContext>(o => o.AddInterceptors(counter)));
        });

    private static async Task<T> Read<T>(HttpResponseMessage response) =>
        (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<T>())!;

    private static async Task<GroupResponse> Group(HttpClient client, string name, string currency = "VND") =>
        await Read<GroupResponse>(await client.PostAsJsonAsync("/groups", new { name, currency }));

    private static async Task<Guid> Spot(HttpClient client, Guid group, string name) =>
        (await Read<MemberResponse>(await client.PostAsJsonAsync($"/groups/{group}/members", new { name }))).Id;

    private static async Task<string> Charge(HttpClient client, Guid group, Guid payer, Guid participant, int total)
    {
        using var result = await client.PostAsJsonAsync($"/groups/{group}/events", new
        {
            title = "Ticket", date = "2026-12-23", total, split = "Equal",
            payments = new[] { new { memberId = payer, amount = total } },
            participants = new[] { new { memberId = participant } }
        });
        return result.EnsureSuccessStatusCode().Headers.Location!.ToString();
    }

    [Fact]
    public async Task Dashboard_batches_joined_groups_and_separates_currencies_and_directions()
    {
        var counter = new QueryCounter();
        await using var app = App(counter);
        using var client = app.CreateClient();
        using var other = app.CreateClient();
        const string path = "/api/dashboard";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
        await client.RegisterAsync("Riley");
        await other.RegisterAsync("Taylor");
        await Group(other, "Private");
        var credit = await Group(client, "Credit", "VND");
        var guest = await Spot(client, credit.Id, "Guest");
        await Charge(client, credit.Id, credit.MyMembershipId, guest, 40);
        counter.Reads = 0;
        var one = await Read<DashboardResponse>(await client.GetAsync(path));
        var baseline = counter.Reads;
        Assert.True(baseline > 0);
        Assert.Equal(new DashboardGroup(credit.Id, "Credit", "VND", credit.MyMembershipId, true, 2, 1, 40),
            Assert.Single(one.Groups));

        var debit = await Group(client, "Debt", "VND");
        var payer = await Spot(client, debit.Id, "Host");
        await Charge(client, debit.Id, payer, debit.MyMembershipId, 30);
        var checkedEvent = await Charge(client, debit.Id, payer, debit.MyMembershipId, 50);
        (await client.PatchAsJsonAsync(checkedEvent + "/accounting", new { isAccountedFor = true })).EnsureSuccessStatusCode();
        var trip = await Group(client, "Outing");
        var rider = await Spot(client, trip.Id, "Rider");
        await Charge(client, trip.Id, trip.MyMembershipId, rider, 100000);
        counter.Reads = 0;
        using var response = await client.GetAsync(path);
        var all = await Read<DashboardResponse>(response);
        Assert.Equal(baseline, counter.Reads);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal([credit.Id, debit.Id, trip.Id], all.Groups.Select(g => g.Id));
        Assert.Equal(-30m, all.Groups[1].Balance);
        Assert.Equal(1, all.Groups[1].UncheckedEventCount);
        Assert.Equal(new CurrencyTotals("VND", 100040, 30), Assert.Single(all.Totals));
    }

    private record Invitation(string Token);
    private record Pending(Guid ClaimId, string ReviewVersion);

    [Fact]
    public async Task Claimed_member_keeps_identity_and_history_without_gaining_management_rights()
    {
        await using var app = App(new());
        using var owner = app.CreateClient();
        using var member = app.CreateClient();
        await owner.RegisterAsync("Sasha");
        var group = await Group(owner, "Rail");
        var path = $"/groups/{group.Id}";
        var spot = await Spot(owner, group.Id, "Nickname");
        var accountId = await member.RegisterAsync("Robin");
        await Charge(owner, group.Id, group.MyMembershipId, spot, 12000);
        var invite = await Read<Invitation>(await owner.PostAsync($"{path}/claims/{spot}", null));
        (await member.PostAsJsonAsync("/api/claims/pending", invite)).EnsureSuccessStatusCode();
        var pending = await Read<Pending>(await member.GetAsync("/api/claims/pending"));
        (await member.PostAsJsonAsync("/api/claims/confirm", new { pending.ClaimId, pending.ReviewVersion, accountId })).EnsureSuccessStatusCode();
        var detail = await Read<GroupResponse>(await member.GetAsync(path));
        Assert.Equal(spot, detail.MyMembershipId);
        Assert.False(detail.IsCreator);
        Assert.Equal(detail, Assert.Single(await Read<GroupResponse[]>(await member.GetAsync("/groups"))));
        var dashboard = await Read<DashboardResponse>(await member.GetAsync("/api/dashboard"));
        Assert.Equal(new DashboardGroup(group.Id, "Rail", "VND", spot, false, 2, 1, -12000), Assert.Single(dashboard.Groups));
        var rate = new { code = "THB", name = "Baht", symbol = "฿", quantity = 1, vndRate = 750, decimalPlaces = 2 };
        (await member.PutAsJsonAsync(path + "/currencies/THB", new { replacement = rate })).EnsureSuccessStatusCode();
        Assert.Equal("THB", Assert.Single((await Read<GroupResponse>(await owner.GetAsync(path))).ExchangeRates!).Code);
        var spare = await Spot(owner, group.Id, "Unused");
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PatchAsJsonAsync(path, new { name = "Renamed" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.DeleteAsync($"{path}/members/{spare}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.DeleteAsync($"{path}/members/{group.MyMembershipId}")).StatusCode);
    }

    [Fact]
    public async Task Leader_can_rename_and_remove_unused_spots_but_deletion_cannot_reset_history()
    {
        await using var app = App(new());
        using var owner = app.CreateClient();
        await owner.RegisterAsync("Brooke");
        var group = await Group(owner, "Picnic");
        var path = $"/groups/{group.Id}";
        var update = await Read<GroupResponse>(await owner.PatchAsJsonAsync(path, new { name = " Park ", currency = "VND" }));
        Assert.Equal(group with { Name = "Park", Currency = "VND" }, update);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PatchAsJsonAsync(path, new { currency = "JPY" })).StatusCode);
        var unused = await Spot(owner, group.Id, "Spare");
        var invite = await Read<Invitation>(await owner.PostAsync($"{path}/claims/{unused}", null));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"{path}/members/{unused}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PostAsJsonAsync("/api/claims/pending", invite)).StatusCode);
        var payer = await Spot(owner, group.Id, "Payer");
        var rider = await Spot(owner, group.Id, "Rider");
        var charge = await Charge(owner, group.Id, payer, rider, 15);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.DeleteAsync($"{path}/members/{payer}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(charge)).StatusCode);
        foreach (var id in new[] { payer, rider })
            Assert.Equal(HttpStatusCode.Conflict, (await owner.DeleteAsync($"{path}/members/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PatchAsJsonAsync(path, new { currency = "USD" })).StatusCode);
        var renamed = await Read<GroupResponse>(await owner.PatchAsJsonAsync(path, new { name = "Finished" }));
        Assert.Equal(update with { Name = "Finished", CurrencyLocked = true }, renamed);
    }
}
