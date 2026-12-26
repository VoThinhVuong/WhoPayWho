using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Api.Features.Settlements;

namespace WhoPayWho.Api.Tests;

public class EventAccountingTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private WebApplicationFactory<Program> App() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));

    private static async Task<int> Add(HttpClient client, string url, string name)
    {
        using var result = await client.PostAsJsonAsync(url, new { name });
        var json = await result.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
        return json.GetProperty("id").GetInt32();
    }

    [Fact]
    public async Task Preview_is_read_only_and_matches_saved_balances_in_group_currency()
    {
        await using var factory = App();
        using var client = factory.CreateClient();
        await client.RegisterAsync("Alice");
        var id = await Add(client, "/groups", "Trip");
        var group = $"/groups/{id}";
        var bob = await Add(client, group + "/members", "Bob");
        var chi = await Add(client, group + "/members", "Chi");
        var alice = (await client.GetFromJsonAsync<JsonElement[]>(group + "/members"))![0].GetProperty("id").GetInt32();
        var events = group + "/events";
        var bill = new
        {
            title = "Lunch", date = "2026-12-24", split = "Equal", total = 100m,
            payments = new[] { new { memberId = alice, amount = 100m } },
            participants = new[] { new { memberId = chi }, new { memberId = bob }, new { memberId = alice } }
        };
        var invalid = bill with { total = 1.50m, payments = [new { memberId = alice, amount = 1.50m }] };
        foreach (var url in new[] { events, events + "/preview" })
        {
            var rejected = await client.PostAsJsonAsync(url, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            var problem = await rejected.Content.ReadFromJsonAsync<EventValidationProblem>();
            Assert.Equal("invalid_input", problem!.Code);
            Assert.Contains(problem.Issues, issue => issue.Code == "currency_precision" &&
                issue.Field == "payments[0].amount" && issue.MemberId == alice);
        }

        await using var db = postgres.NewContext();
        var before = await db.Groups.AsNoTracking().SingleAsync(g => g.Id == id);
        var response = await client.PostAsJsonAsync(events + "/preview", bill);
        var preview = await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<EventPreviewResponse>();
        Assert.Equal(new EventPreviewMember(alice, 100m, 34m, 66m), preview!.Members[0]);
        Assert.Equal(new EventPreviewMember(bob, 0m, 33m, -33m), preview.Members[1]);
        Assert.Equal(new EventPreviewMember(chi, 0m, 33m, -33m), preview.Members[2]);
        var after = await db.Groups.AsNoTracking().SingleAsync(g => g.Id == id);
        Assert.Equal(before.CalculationVersion, after.CalculationVersion);
        Assert.Null(after.CurrencyLockedAt);
        Assert.False(await db.Memberships.AnyAsync(m => m.GroupId == id && m.FirstFinancialUseAt != null));
        Assert.Empty((await client.GetFromJsonAsync<JsonElement[]>(events))!);
        var saved = await client.PostAsJsonAsync(events, bill);
        saved.EnsureSuccessStatusCode();
        var detail = await client.GetFromJsonAsync<JsonElement>(saved.Headers.Location);
        Assert.Equal(preview.Members, detail.GetProperty("members").Deserialize<EventPreviewMember[]>(JsonSerializerOptions.Web));
        Assert.False(Assert.Single((await client.GetFromJsonAsync<JsonElement[]>(events))!).TryGetProperty("members", out _));
        var balances = await client.GetFromJsonAsync<BalanceResponse[]>(group + "/balances");
        Assert.Equal(preview.Members.Select(m => (m.MemberId, m.Net)), balances!.Select(m => (m.MemberId, m.Balance)));
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(saved.Headers.Location)).StatusCode);
        Assert.NotNull((await db.Groups.SingleAsync(g => g.Id == id)).CurrencyLockedAt);
        Assert.False(await db.Memberships.AnyAsync(m => m.GroupId == id && m.FirstFinancialUseAt == null));
    }

    [Fact]
    public async Task Concurrent_replacements_are_atomic_and_a_later_save_overwrites_them()
    {
        await using var factory = App();
        using var client = factory.CreateClient();
        await client.RegisterAsync("Kim");
        var group = $"/groups/{await Add(client, "/groups", "Weekend")}";
        var a = await Add(client, group + "/members", "An");
        var b = await Add(client, group + "/members", "Bao");
        var events = group + "/events";
        var bill = new
        {
            title = "Tea", date = "2026-12-24", split = "Equal", total = 50,
            payments = new[] { new { memberId = a, amount = 50 } },
            participants = new[] { new { memberId = b } }
        };
        var refund = bill with
        {
            title = "Return", total = -80,
            payments = [new { memberId = b, amount = -80 }],
            participants = [new { memberId = a }]
        };
        var created = await client.PostAsJsonAsync(events, bill);
        var location = created.EnsureSuccessStatusCode().Headers.Location;
        var saves = await Task.WhenAll(client.PutAsJsonAsync(location, bill), client.PutAsJsonAsync(location, refund));
        foreach (var save in saves) save.EnsureSuccessStatusCode();

        var detail = await client.GetFromJsonAsync<JsonElement>(location);
        var winner = detail.GetProperty("title").GetString() == bill.title ? bill : refund;
        Assert.Equal(winner.total, detail.GetProperty("total").GetDecimal());
        Assert.Equal(winner.payments[0].memberId, detail.GetProperty("payments")[0].GetProperty("memberId").GetInt32());
        Assert.Equal(winner.participants[0].memberId, detail.GetProperty("participants")[0].GetProperty("memberId").GetInt32());
        var last = bill with { title = "Final" };
        (await client.PutAsJsonAsync(location, last)).EnsureSuccessStatusCode();
        Assert.Equal(last.title, (await client.GetFromJsonAsync<JsonElement>(location)).GetProperty("title").GetString());
    }

    [Fact]
    public async Task Only_creator_can_check_and_everyone_must_uncheck_before_edit_or_delete()
    {
        await using var factory = App();
        using var leader = factory.CreateClient();
        using var member = factory.CreateClient();
        await leader.RegisterAsync("Dara");
        var account = await member.RegisterAsync("Eric");
        var id = await Add(leader, "/groups", "Holiday");
        var group = $"/groups/{id}";
        var bob = await Add(leader, group + "/members", "Bob");
        var chi = await Add(leader, group + "/members", "Chi");
        var an = await Add(leader, group + "/members", "An");
        var di = await Add(leader, group + "/members", "Di");
        await using var db = postgres.NewContext();
        await db.Memberships.Where(m => m.Id == bob).ExecuteUpdateAsync(s => s.SetProperty(m => m.UserId, account));
        var events = group + "/events";
        var bill = new
        {
            title = "Lunch", date = "2026-12-24", split = "Itemized", total = 100,
            payments = new[] { new { memberId = bob, amount = 100 } },
            participants = new[] { new { memberId = chi, coveredBy = an } },
            itemization = new { subtotal = 90, items = new[] { new { memberId = di, amount = 30, label = "tea" } } }
        };
        var forged = new { bill.title, bill.date, bill.split, bill.total, bill.payments, bill.participants,
            bill.itemization, isAccountedFor = true };
        Assert.Equal(HttpStatusCode.BadRequest, (await leader.PostAsJsonAsync(events, forged)).StatusCode);
        var saved = await member.PostAsJsonAsync(events, bill);
        var original = await saved.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(original.GetProperty("isAccountedFor").GetBoolean());
        var location = saved.Headers.Location!.ToString();
        Assert.Equal(HttpStatusCode.BadRequest, (await leader.PutAsJsonAsync(location, forged)).StatusCode);
        var patch = location + "/accounting";
        var exclude = new { isAccountedFor = true };
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PatchAsJsonAsync(patch, exclude)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await leader.PatchAsJsonAsync(patch, new { })).StatusCode);
        for (var i = 0; i < 2; i++)
            (await leader.PatchAsJsonAsync(patch, exclude)).EnsureSuccessStatusCode();
        Assert.True(Assert.Single((await member.GetFromJsonAsync<JsonElement[]>(events))!).GetProperty("isAccountedFor").GetBoolean());
        var checkedDetail = await member.GetFromJsonAsync<JsonElement>(location);
        var breakdown = checkedDetail.GetProperty("members").Deserialize<EventPreviewMember[]>(JsonSerializerOptions.Web)!;
        Assert.Contains(new EventPreviewMember(an, 0, 67, -67), breakdown);
        Assert.Contains(new EventPreviewMember(chi, 0, 0, 0), breakdown);
        Assert.All((await member.GetFromJsonAsync<BalanceResponse[]>(group + "/balances"))!, b => Assert.Equal(0, b.Balance));
        Assert.Equal(HttpStatusCode.NoContent, (await member.GetAsync(group + "/settlements/latest")).StatusCode);
        foreach (var client in new[] { member, leader })
        {
            Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync(location, bill)).StatusCode);
            Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync(location)).StatusCode);
        }
        (await leader.PatchAsJsonAsync(patch, new { isAccountedFor = false })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await member.PutAsJsonAsync(location, bill with { total = 0 })).StatusCode);
        Assert.Equal("tea", (await member.GetFromJsonAsync<JsonElement>(location))
            .GetProperty("itemization").GetProperty("items")[0].GetProperty("label").GetString());
        var replacement = new
        {
            title = "Cab", date = "2026-12-25", split = "Equal", total = 120,
            payments = new[] { new { memberId = bob, amount = 120 } },
            participants = new[] { new { memberId = chi } }
        };
        (await member.PutAsJsonAsync(location, replacement)).EnsureSuccessStatusCode();
        var result = await leader.GetFromJsonAsync<JsonElement>(location);
        Assert.Equal(original.GetProperty("id").GetInt32(), result.GetProperty("id").GetInt32());
        Assert.Equal("Cab", result.GetProperty("title").GetString());
        Assert.Equal(JsonValueKind.Null, result.GetProperty("itemization").ValueKind);
        Assert.Equal(JsonValueKind.Null, result.GetProperty("participants")[0].GetProperty("coveredBy").ValueKind);
        Assert.Equal(120, result.GetProperty("payments")[0].GetProperty("amount").GetDecimal());
        Assert.Equal(HttpStatusCode.NoContent, (await member.DeleteAsync(location)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await leader.PutAsJsonAsync(location, replacement)).StatusCode);
        Assert.Equal(4, await db.Memberships.CountAsync(m => m.GroupId == id && m.FirstFinancialUseAt != null));
    }
}
