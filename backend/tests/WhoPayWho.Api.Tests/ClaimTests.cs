using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class ClaimTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private const string Pending = "/api/claims/pending";
    private const string Confirm = "/api/claims/confirm";
    private record Invitation(string Token);
    private record Preview(int ClaimId, string MemberName, string ReviewVersion);

    private WebApplicationFactory<Program> CreateApp() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));

    private static async Task<T> Create<T>(HttpClient client, string path, string name)
    {
        using var response = await client.PostAsJsonAsync(path, new { name });
        return (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<Invitation> Issue(HttpClient client, string path)
    {
        using var response = await client.PostAsync(path, null);
        Assert.True(response.Headers.CacheControl?.NoStore);
        return (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<Invitation>())!;
    }

    [Fact]
    public async Task Private_claim_preserves_expenses_and_survives_sign_in()
    {
        await using var app = CreateApp();
        using var creator = app.CreateClient();
        using var claimant = app.CreateClient();
        var creatorId = await creator.RegisterAsync("Alice");
        var group = await Create<GroupResponse>(creator, "/groups", "Dinner");
        var path = $"/groups/{group.Id}";
        var alice = Assert.Single((await creator.GetFromJsonAsync<MemberResponse[]>(path + "/members"))!);
        var bob = await Create<MemberResponse>(creator, path + "/members", "Bob");
        var other = await Create<MemberResponse>(creator, path + "/members", "Chi");
        (await creator.PostAsJsonAsync(path + "/events", new
        {
            title = "Lunch", date = "2026-12-01", total = 90, split = "Equal",
            payments = new[] { new { memberId = alice.Id, amount = 90 } },
            participants = new[] { new { memberId = alice.Id }, new { memberId = bob.Id } }
        })).EnsureSuccessStatusCode();
        var details = $"{path}/members/{bob.Id}/explanation";
        var before = (await creator.GetFromJsonAsync<JsonObject>(details))!;
        var invite = await Issue(creator, $"{path}/claims/{bob.Id}");
        Assert.Equal(HttpStatusCode.BadRequest, (await claimant.PostAsJsonAsync(Pending, invite)).StatusCode);
        var token = await claimant.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
        claimant.DefaultRequestHeaders.Add("X-CSRF-TOKEN", token!.Token);
        (await claimant.PostAsJsonAsync(Pending, invite)).EnsureSuccessStatusCode();
        var spot = await claimant.GetFromJsonAsync<Preview>(Pending);
        Assert.Equal("Bob", spot!.MemberName);
        claimant.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        var accountId = await claimant.RegisterAsync("Robert");
        Assert.Equal(spot, await claimant.GetFromJsonAsync<Preview>(Pending));
        Assert.Equal(HttpStatusCode.NotFound, (await claimant.GetAsync(details)).StatusCode);
        (await creator.PostAsJsonAsync(Pending, invite)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await creator.PostAsJsonAsync(Confirm,
            new { spot.ClaimId, spot.ReviewVersion, accountId = creatorId })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await claimant.PostAsJsonAsync(Confirm,
            new { spot.ClaimId, spot.ReviewVersion, accountId = creatorId })).StatusCode);

        (await claimant.PostAsJsonAsync(Confirm, new { spot.ClaimId, spot.ReviewVersion, accountId })).EnsureSuccessStatusCode();
        var after = (await claimant.GetFromJsonAsync<JsonObject>(details))!;
        Assert.NotEqual(before["groupRevision"]!.GetValue<string>(), after["groupRevision"]!.GetValue<string>());
        before.Remove("groupRevision");
        after.Remove("groupRevision");
        Assert.True(JsonNode.DeepEquals(before, after));
        Assert.Equal(HttpStatusCode.NotFound, (await claimant.PostAsJsonAsync(Pending, invite)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await creator.PostAsync($"{path}/claims/{bob.Id}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await claimant.GetAsync(path + "/claims")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await claimant.PostAsync($"{path}/claims/{other.Id}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await claimant.DeleteAsync($"{path}/claims/{other.Id}")).StatusCode);
    }

    [Fact]
    public async Task Replaced_revoked_expired_and_cross_group_links_fail()
    {
        await using var app = CreateApp();
        using var creator = app.CreateClient();
        await creator.RegisterAsync("Carla");
        var first = await Create<GroupResponse>(creator, "/groups", "Trip");
        var second = await Create<GroupResponse>(creator, "/groups", "Trip two");
        var spot = await Create<MemberResponse>(creator, $"/groups/{first.Id}/members", "Zoe");
        var path = $"/groups/{first.Id}/claims/{spot.Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await creator.PostAsync($"/groups/{second.Id}/claims/{spot.Id}", null)).StatusCode);
        var original = await Issue(creator, path);
        (await creator.PostAsJsonAsync(Pending, original)).EnsureSuccessStatusCode();
        var replacement = await Issue(creator, path);
        Assert.Equal(HttpStatusCode.NotFound, (await creator.GetAsync(Pending)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await creator.PostAsJsonAsync(Pending, original)).StatusCode);
        (await creator.DeleteAsync(path)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await creator.PostAsJsonAsync(Pending, replacement)).StatusCode);
        var expired = await Issue(creator, path);
        await using var db = postgres.NewContext();
        await db.MembershipClaims.Where(c => c.MembershipId == spot.Id && c.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.CreatedAt, DateTime.UtcNow.AddDays(-2))
                .SetProperty(c => c.ExpiresAt, DateTime.UtcNow.AddDays(-1)));
        Assert.Equal(HttpStatusCode.NotFound, (await creator.PostAsJsonAsync(Pending, expired)).StatusCode);
        await Issue(creator, path);
    }

    [Fact]
    public async Task Two_simultaneous_confirmations_have_one_winner()
    {
        await using var app = CreateApp();
        using var creator = app.CreateClient();
        using var first = app.CreateClient();
        using var second = app.CreateClient();
        await creator.RegisterAsync("Tom");
        var a = await first.RegisterAsync("One");
        var b = await second.RegisterAsync("Two");
        var group = await Create<GroupResponse>(creator, "/groups", "Train");
        var spot = await Create<MemberResponse>(creator, $"/groups/{group.Id}/members", "Guest");
        var invite = await Issue(creator, $"/groups/{group.Id}/claims/{spot.Id}");
        (await first.PostAsJsonAsync(Pending, invite)).EnsureSuccessStatusCode();
        (await second.PostAsJsonAsync(Pending, invite)).EnsureSuccessStatusCode();
        var preview = (await first.GetFromJsonAsync<Preview>(Pending))!;
        var results = await Task.WhenAll(first.PostAsJsonAsync(Confirm, new { preview.ClaimId, preview.ReviewVersion, accountId = a }),
            second.PostAsJsonAsync(Confirm, new { preview.ClaimId, preview.ReviewVersion, accountId = b }));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.NotFound], results.Select(r => r.StatusCode).Order());
        await using var db = postgres.NewContext();
        var claim = await db.MembershipClaims.SingleAsync(c => c.Id == preview.ClaimId);
        Assert.Equal(results[0].IsSuccessStatusCode ? a : b, claim.ConsumedByUserId);
        Assert.Equal(claim.ConsumedByUserId, (await db.Memberships.FindAsync(spot.Id))!.UserId);
    }
}
