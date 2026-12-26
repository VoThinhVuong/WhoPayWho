using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Api.Features.Groups;
using WhoPayWho.Api.Features.Settlements;

namespace WhoPayWho.Api.Tests;

public class SettlementTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private WebApplicationFactory<Program> Factory() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));

    private static async Task<int> Create(HttpClient client, string path, object body)
    {
        using var response = await client.PostAsJsonAsync(path, body);
        return (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    private static object Bill(int payer, int total, string date, params int[] members) => new
    {
        title = "Bill", date, total, split = "Equal",
        payments = new[] { new { memberId = payer, amount = total } },
        participants = members.Select(memberId => new { memberId })
    };

    private static async Task<LiveSettlementResponse> Preview(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<LiveSettlementResponse>(url + "/settlements"))!;

    private static Task<HttpResponseMessage> Finalise(HttpClient client, string url, LiveSettlementResponse plan) =>
        client.PostAsJsonAsync(url + "/settlements/finalise", new { plan.Mode, plan.PreviewVersion });

    [Fact]
    public async Task Guest_creator_saves_replaces_and_reopens_a_members_preview()
    {
        await using var factory = Factory();
        using var leader = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        using var member = factory.CreateClient();
        async Task Token()
        {
            var csrf = await leader.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
            leader.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
            leader.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf!.Token);
        }
        await Token();
        (await leader.PostAsJsonAsync("/api/auth/guest", new { name = "Alice" })).EnsureSuccessStatusCode();
        await Token();
        var groupId = await Create(leader, "/groups", new { name = "Holiday" });
        var url = $"/groups/{groupId}";
        var latest = url + "/settlements/latest";
        var alice = Assert.Single((await leader.GetFromJsonAsync<MemberResponse[]>(url + "/members"))!).Id;
        var bob = new MembershipRow { GroupId = groupId, Name = "Bob", UserId = await member.RegisterAsync("Robert") };
        await using var db = postgres.NewContext();
        db.Memberships.Add(bob);
        await db.SaveChangesAsync();
        var chi = await Create(leader, url + "/members", new { name = "Chi" });
        var people = new[] { alice, bob.Id, chi };
        var first = await Create(leader, url + "/events", Bill(alice, 900000, "2026-12-10", people));
        var second = await Create(member, url + "/events", Bill(bob.Id, 120000, "2026-12-09", people));
        var plan = await Preview(member, url);
        Assert.Equal("VND", plan.Currency);
        Assert.Equal([second, first], plan.IncludedEventIds);
        Assert.Equal(people, plan.Members.Select(m => m.Id));
        Assert.Equal(["Alice", "Bob", "Chi"], plan.Members.Select(m => m.Name));
        Assert.Equal(
            [new IncludedEventSummary(second, "Bill", new DateOnly(2026, 12, 9), 120000),
             new IncludedEventSummary(first, "Bill", new DateOnly(2026, 12, 10), 900000)],
            plan.IncludedEvents);
        Assert.Equal(2, plan.Transfers.Count);
        Assert.Equal(plan.PreviewVersion, (await Preview(leader, url)).PreviewVersion);
        Assert.Equal(HttpStatusCode.NoContent, (await leader.GetAsync(latest)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Finalise(member, url, plan)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Finalise(leader, url, plan with { Mode = "Direct" })).StatusCode);
        var explanationUrl = $"{url}/members/{bob.Id}/explanation";
        var explanation = await member.GetFromJsonAsync<LiveExplanationResponse>(explanationUrl);
        Assert.Equal([80000m, -220000m], explanation!.Events.Select(line => line.RunningBalance));
        Assert.Equal(explanation.Balance, explanation.Events.Last().RunningBalance);
        Assert.Equal(plan.GroupRevision, explanation.GroupRevision);
        var direct = await member.GetFromJsonAsync<LiveSettlementResponse>(url + "/settlements?mode=Direct");
        Assert.Equal(plan.GroupRevision, direct!.GroupRevision);
        Assert.NotEqual(plan.PreviewVersion, direct.PreviewVersion);
        var directExplanation = await member.GetFromJsonAsync<LiveExplanationResponse>(explanationUrl + "?mode=Direct");
        Assert.Equal(plan.GroupRevision, directExplanation!.GroupRevision);
        var detailUrl = $"{url}/events/{second}";
        var detail = await member.GetFromJsonAsync<EventDetailResponse>(detailUrl, Json);
        Assert.Equal(plan.GroupRevision, detail!.GroupRevision);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync($"{url}/members/{int.MaxValue}/explanation")).StatusCode);

        (await Finalise(leader, url, plan)).EnsureSuccessStatusCode();
        Assert.DoesNotContain("groupRevision", await member.GetStringAsync(latest));
        var frozen = await member.GetFromJsonAsync<SettlementSnapshot>(latest, Json);
        Assert.Equal([560000m, -220000m, -340000m], frozen!.Explanations.Select(e => e.Balance));
        var empty = await Preview(member, url);
        Assert.Empty(empty.IncludedEventIds);
        Assert.Empty(empty.IncludedEvents);
        Assert.NotEqual(plan.GroupRevision, empty.GroupRevision);
        var currentDetail = await member.GetFromJsonAsync<EventDetailResponse>(detailUrl, Json);
        Assert.Equal(empty.GroupRevision, currentDetail!.GroupRevision);
        Assert.Equal(HttpStatusCode.Conflict, (await Finalise(leader, url, empty)).StatusCode);
        var taxi = await Create(member, url + "/events", Bill(chi, 300000, "2026-12-11", people));
        var current = await Preview(member, url);
        Assert.Equal([taxi], current.IncludedEventIds);
        Assert.Equal(2, current.Transfers.Count);
        Assert.All(current.Transfers, t => { Assert.Equal(100000m, t.Amount); Assert.Equal(chi, t.ToId); });

        async Task Reopen(int id) => (await leader.PatchAsJsonAsync($"{url}/events/{id}/accounting",
            new { isAccountedFor = false })).EnsureSuccessStatusCode();
        await Reopen(second);
        Assert.Equal(HttpStatusCode.Conflict, (await Finalise(leader, url, current)).StatusCode);
        Assert.Equal(frozen.SettledAt, (await member.GetFromJsonAsync<SettlementSnapshot>(latest, Json))!.SettledAt);
        var next = await Preview(member, url);
        (await Finalise(leader, url, next)).EnsureSuccessStatusCode();
        await Reopen(second);
        (await member.PutAsJsonAsync($"{url}/events/{second}", Bill(alice, 150000, "2026-12-09", people))).EnsureSuccessStatusCode();
        (await member.DeleteAsync($"{url}/events/{second}")).EnsureSuccessStatusCode();
        var replacement = await member.GetFromJsonAsync<SettlementSnapshot>(latest, Json);
        Assert.Equal([second, taxi], replacement!.Preview.IncludedEventIds);
        Assert.Equal(120000m, replacement.Events.First().Total);
        Assert.Equal(bob.Id, replacement.Events.First().Payments.Single().MemberId);
    }

    // Simulate failure after writing the checklist and snapshot, before the outer transaction commits.
    private sealed class RejectVersion : SaveChangesInterceptor
    {
        public bool Enabled { get; set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Enabled && data.Context!.ChangeTracker.Entries<GroupRow>().Any(e => e.Property(g => g.CalculationVersion).IsModified))
                throw new ConflictException("Test version update failure");
            return base.SavingChangesAsync(data, result, cancellationToken);
        }
    }

    [Fact]
    public async Task Failed_version_update_preserves_old_snapshot_and_open_checklist()
    {
        await using var factory = Factory();
        var failure = new RejectVersion();
        await using var app = factory.WithWebHostBuilder(b =>
            b.ConfigureServices(services => services.AddDbContext<AppDbContext>(o => o.AddInterceptors(failure))));
        using var client = app.CreateClient();
        await client.RegisterAsync("Rollback");
        var groupId = await Create(client, "/groups", new { name = "Rollback" });
        var url = $"/groups/{groupId}";
        var id = Assert.Single((await client.GetFromJsonAsync<MemberResponse[]>(url + "/members"))!).Id;
        await Create(client, url + "/events", Bill(id, 100, "2026-12-01", id));
        (await Finalise(client, url, await Preview(client, url))).EnsureSuccessStatusCode();
        var saved = await client.GetStringAsync(url + "/settlements/latest");
        await Create(client, url + "/events", Bill(id, 200, "2026-12-02", id));
        var plan = await Preview(client, url);
        failure.Enabled = true;
        var failed = await Finalise(client, url, plan);
        Assert.Equal(HttpStatusCode.Conflict, failed.StatusCode);
        Assert.Contains("Test version update failure", await failed.Content.ReadAsStringAsync());
        Assert.Equal(saved, await client.GetStringAsync(url + "/settlements/latest"));
        Assert.Equal(plan.IncludedEventIds, (await Preview(client, url)).IncludedEventIds);
        Assert.Equal(plan.PreviewVersion, (await Preview(client, url)).PreviewVersion);
    }

    [Theory]
    [InlineData("finalise")]
    [InlineData("edit")]
    [InlineData("selection")]
    public async Task Concurrent_writes_cannot_change_the_reviewed_result(string race)
    {
        await using var factory = Factory();
        using var leader = factory.CreateClient();
        await leader.RegisterAsync("Race" + race);
        var groupId = await Create(leader, "/groups", new { name = race });
        var url = $"/groups/{groupId}";
        var id = Assert.Single((await leader.GetFromJsonAsync<MemberResponse[]>(url + "/members"))!).Id;
        var bill = await Create(leader, url + "/events", Bill(id, 100, "2026-12-01", id));
        var path = $"{url}/events/{bill}";
        var plan = await Preview(leader, url);
        Assert.Empty(plan.Transfers);
        var first = Finalise(leader, url, plan);
        var other = race switch
        {
            "edit" => leader.PutAsJsonAsync(path, Bill(id, 200, "2026-12-01", id)),
            "selection" => leader.PatchAsJsonAsync(path + "/accounting", new { isAccountedFor = true }),
            _ => Finalise(leader, url, plan)
        };
        var replies = await Task.WhenAll(first, other);
        if (race == "selection") Assert.True(replies[1].IsSuccessStatusCode);
        else
        {
            Assert.Single(replies, r => r.IsSuccessStatusCode);
            Assert.Single(replies, r => r.StatusCode == HttpStatusCode.Conflict);
        }
        if (race == "finalise" || replies[0].IsSuccessStatusCode)
        {
            var saved = await leader.GetFromJsonAsync<SettlementSnapshot>(url + "/settlements/latest", Json);
            Assert.Equal(100m, Assert.Single(saved!.Events).Total);
            Assert.Empty((await Preview(leader, url)).IncludedEventIds);
        }
        else
        {
            Assert.Equal(HttpStatusCode.Conflict, replies[0].StatusCode);
            Assert.Equal(HttpStatusCode.NoContent, (await leader.GetAsync(url + "/settlements/latest")).StatusCode);
        }
    }
}
