using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Groups;
using WhoPayWho.Api.Features.Settlements;

namespace WhoPayWho.Api.Tests;

public class GroupManagementTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private WebApplicationFactory<Program> App() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));

    private static async Task<T> Read<T>(HttpResponseMessage response) =>
        (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<T>())!;

    private static async Task<GroupResponse> New(HttpClient client, params string[] names) =>
        await Read<GroupResponse>(await client.PostAsJsonAsync("/groups", new { name = "Trip", memberNames = names }));

    private static async Task<HttpResponseMessage> Delete(HttpClient client, DeletionPreview preview)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/groups/{preview.GroupId}")
        {
            Content = JsonContent.Create(new DeleteGroupRequest(preview.Name, preview.ReviewVersion))
        };
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task Creation_and_batches_preserve_input_order_and_never_partially_save()
    {
        await using var app = App();
        using var client = app.CreateClient();
        await client.RegisterAsync("Ruby");
        var conflict = await client.PostAsJsonAsync("/groups", new
        {
            name = "Trip", memberNames = new[] { "An", " Binh ", "an", " RUBY " }
        });
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        var problem = await conflict.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("duplicate_member", problem.GetProperty("code").GetString());
        Assert.Equal([2, 3], problem.GetProperty("indices").Deserialize<int[]>()!);
        Assert.Empty((await client.GetFromJsonAsync<GroupResponse[]>("/groups"))!);

        var group = await New(client, " An ", "Ân", "", "Chi");
        var members = $"/groups/{group.Id}/members";
        var batch = members + "/batch";
        Assert.Equal(["Ruby", "An", "Ân", "Chi"], (await client.GetFromJsonAsync<MemberResponse[]>(members))!.Select(m => m.Name));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(batch, new { names = new[] { " " } })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(batch, new { names = new[] { "Dan", "ÂN" } })).StatusCode);
        var results = await Task.WhenAll(
            client.PostAsJsonAsync(batch, new { names = new[] { "Alice", "Bob" } }),
            client.PostAsJsonAsync(batch, new { names = new[] { "bob", "Eve" } }));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
        var added = await Read<MemberResponse[]>(Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created));
        Assert.Equal(results[0].IsSuccessStatusCode ? new[] { "Alice", "Bob" } : ["bob", "Eve"], added.Select(m => m.Name));
        var saved = (await client.GetFromJsonAsync<MemberResponse[]>(members))!;
        Assert.Equal(6, saved.Length);
        Assert.Equal(added, saved.Skip(4));
    }

    private record Invitation(string Token);

    [Fact]
    public async Task Capacity_counts_members_and_serializes_additions_to_the_last_place()
    {
        await using var app = App();
        using var owner = app.CreateClient();
        using var friend = app.CreateClient();
        await owner.RegisterAsync("CapacityOwner");
        var accountId = await friend.RegisterAsync("CapacityFriend");
        await using var db = postgres.NewContext();

        static async Task AtCapacity(HttpResponseMessage response)
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("group_member_limit", problem.GetProperty("code").GetString());
        }

        var names = Enumerable.Range(1, 20).Select(i => $"Person {i}").ToArray();
        var initialUserCount = await db.Users.CountAsync();
        await AtCapacity(await owner.PostAsJsonAsync("/groups", new { name = "Overflow trip", memberNames = names }));
        Assert.Equal(initialUserCount, await db.Users.CountAsync());
        Assert.Empty((await owner.GetFromJsonAsync<GroupResponse[]>("/groups"))!);

        var full = await New(owner, [.. names.Take(19), " ", ""]);
        var fullPath = $"/groups/{full.Id}";
        var fullMembers = (await owner.GetFromJsonAsync<MemberResponse[]>(fullPath + "/members"))!;
        Assert.Equal(20, fullMembers.Length);
        var spot = fullMembers.First(m => m.IsPlaceholder);
        var invite = await Read<Invitation>(await owner.PostAsync($"{fullPath}/claims/{spot.Id}", null));
        (await friend.PostAsJsonAsync("/api/claims/pending", invite)).EnsureSuccessStatusCode();
        var review = (await friend.GetFromJsonAsync<ClaimEndpoints.ClaimPreview>("/api/claims/pending"))!;
        (await friend.PostAsJsonAsync("/api/claims/confirm",
            new { accountId, review.ClaimId, review.ReviewVersion })).EnsureSuccessStatusCode();
        Assert.Equal(20, (await friend.GetFromJsonAsync<MemberResponse[]>(fullPath + "/members"))!.Length);

        var removable = fullMembers.Last(m => m.CanRemove);
        (await owner.DeleteAsync($"{fullPath}/members/{removable.Id}")).EnsureSuccessStatusCode();
        var batch = fullPath + "/members/batch";
        Task<HttpResponseMessage> Add(params string[] members) => owner.PostAsJsonAsync(batch, new { names = members });
        var userCount = await db.Users.CountAsync();
        await AtCapacity(await Add("Overflow One", " ", "Overflow Two"));
        Assert.Equal(userCount, await db.Users.CountAsync());

        var contenders = await Task.WhenAll(Add("Last One", " "), Add("Last Two"));
        Assert.Single(contenders, response => response.StatusCode == HttpStatusCode.Created);
        await AtCapacity(Assert.Single(contenders, response => !response.IsSuccessStatusCode));
        Assert.Equal(userCount + 1, await db.Users.CountAsync());
        Assert.Equal(20, (await owner.GetFromJsonAsync<MemberResponse[]>(fullPath + "/members"))!.Length);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_claim_and_a_placeholder_change_cannot_both_succeed(bool rename)
    {
        await using var app = App();
        using var owner = app.CreateClient();
        using var friend = app.CreateClient();
        var suffix = rename ? "Name" : "Remove";
        await owner.RegisterAsync("Host" + suffix);
        var accountId = await friend.RegisterAsync("Friend" + suffix);
        var group = await New(owner, "Spot");
        var path = $"/groups/{group.Id}";
        var spot = (await owner.GetFromJsonAsync<MemberResponse[]>(path + "/members"))!.Single(m => m.IsPlaceholder);
        var invite = await Read<Invitation>(await owner.PostAsync($"{path}/claims/{spot.Id}", null));
        const string pending = "/api/claims/pending";
        (await friend.PostAsJsonAsync(pending, invite)).EnsureSuccessStatusCode();
        var review = (await friend.GetFromJsonAsync<ClaimEndpoints.ClaimPreview>(pending))!;
        var url = $"{path}/members/{spot.Id}";
        var results = await Task.WhenAll(
            friend.PostAsJsonAsync("/api/claims/confirm", new { accountId, review.ClaimId, review.ReviewVersion }),
            rename ? owner.PatchAsJsonAsync(url, new { name = "Changed" }) : owner.DeleteAsync(url));
        Assert.Single(results, response => response.IsSuccessStatusCode);
        if (results[0].IsSuccessStatusCode)
        {
            Assert.Equal(rename ? HttpStatusCode.Forbidden : HttpStatusCode.Conflict, results[1].StatusCode);
            var joined = (await friend.GetFromJsonAsync<MemberResponse>(url))!;
            Assert.False(joined.IsPlaceholder);
            Assert.Equal("Spot", joined.Name);
        }
        else
        {
            Assert.Equal(rename ? HttpStatusCode.Conflict : HttpStatusCode.NotFound, results[0].StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await friend.GetAsync(path)).StatusCode);
        }
    }

    [Fact]
    public async Task Renaming_requires_fresh_claim_review_and_preserves_personal_identity()
    {
        await using var app = App();
        using var owner = app.CreateClient();
        using var friend = app.CreateClient();
        await owner.RegisterAsync("Renamer");
        var accountId = await friend.RegisterAsync("Violet");
        var group = await New(owner, "Lan");
        var path = $"/groups/{group.Id}";
        var spot = (await owner.GetFromJsonAsync<MemberResponse[]>(path + "/members"))!.Single(m => m.IsPlaceholder);
        var memberUrl = $"{path}/members/{spot.Id}";
        Assert.True(spot.CanRemove && spot.CanRename);
        var invite = await Read<Invitation>(await owner.PostAsync($"{path}/claims/{spot.Id}", null));
        const string pending = "/api/claims/pending";
        (await friend.PostAsJsonAsync(pending, invite)).EnsureSuccessStatusCode();
        var preview = (await friend.GetFromJsonAsync<ClaimEndpoints.ClaimPreview>(pending))!;
        Task<HttpResponseMessage> Confirm(ClaimEndpoints.ClaimPreview review) =>
            friend.PostAsJsonAsync("/api/claims/confirm", new { accountId, review.ClaimId, review.ReviewVersion });
        (await owner.PatchAsJsonAsync(memberUrl, new { name = "Lin" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await Confirm(preview)).StatusCode);
        var refreshed = (await friend.GetFromJsonAsync<ClaimEndpoints.ClaimPreview>(pending))!;
        Assert.Equal("Lin", refreshed.MemberName);
        (await Confirm(refreshed)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.PatchAsJsonAsync(memberUrl, new { name = "Lin2" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await friend.PatchAsJsonAsync($"{path}/members/{group.MyMembershipId}", new { name = "Lin2" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await friend.PatchAsJsonAsync(memberUrl, new { name = "renamer" })).StatusCode);
        var renamed = await Read<MemberResponse>(await friend.PatchAsJsonAsync(memberUrl, new { name = "Linh" }));
        Assert.Equal(new MemberResponse(spot.Id, "Linh", false, false, true, false), renamed);
        Assert.Equal("Violet", (await friend.GetFromJsonAsync<AccountResponse>("/api/auth/me"))!.Name);
        var added = await Read<MemberResponse[]>(await friend.PostAsJsonAsync(path + "/members/batch", new { names = new[] { "Guest" } }));
        Assert.False(Assert.Single(added).CanRemove);
        var impact = (await owner.GetFromJsonAsync<DeletionPreview>(path + "/deletion-preview"))!;
        Assert.Equal(HttpStatusCode.Forbidden, (await friend.GetAsync(path + "/deletion-preview")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Delete(friend, impact)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Delete(owner, impact)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await friend.GetAsync(memberUrl)).StatusCode);
        Assert.Equal(accountId, (await friend.GetFromJsonAsync<AccountResponse>("/api/auth/me"))!.Id);
    }

    // Fail immediately after the database runs the cascades, before the outer transaction commits.
    private sealed class RejectDelete : SaveChangesInterceptor
    {
        public bool Reject { get; set; }
        public override ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
            CancellationToken cancellationToken = default)
        {
            if (Reject) throw new ConflictException("Simulated delete failure");
            return base.SavedChangesAsync(eventData, result, cancellationToken);
        }
    }

    [Fact]
    public async Task Guest_creator_must_review_latest_impact_before_atomic_deletion()
    {
        var failure = new RejectDelete();
        await using var factory = App();
        await using var app = factory.WithWebHostBuilder(b =>
            b.ConfigureServices(s => s.ConfigureDbContext<AppDbContext>(o => o.AddInterceptors(failure))));
        using var guest = app.CreateClient();
        async Task SetToken()
        {
            var csrf = await guest.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
            guest.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
            guest.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf!.Token);
        }
        await SetToken();
        (await guest.PostAsJsonAsync("/api/auth/guest", new { name = "Guest owner" })).EnsureSuccessStatusCode();
        await SetToken();
        var group = await New(guest, "Recipient");
        var other = await New(guest);
        var path = $"/groups/{group.Id}";
        var spot = (await guest.GetFromJsonAsync<MemberResponse[]>(path + "/members"))!.Single(m => m.IsPlaceholder);
        var reviewPath = path + "/deletion-preview";
        var previous = (await guest.GetFromJsonAsync<DeletionPreview>(reviewPath))!;
        var invite = await Read<Invitation>(await guest.PostAsync($"{path}/claims/{spot.Id}", null));
        Assert.Equal(HttpStatusCode.Conflict, (await Delete(guest, previous)).StatusCode);
        (await guest.PostAsJsonAsync(path + "/events", new
        {
            title = "Fare", date = "2026-12-24", total = 100, split = "Equal",
            payments = new[] { new { memberId = group.MyMembershipId, amount = 100 } },
            participants = new[] { new { memberId = spot.Id } }
        })).EnsureSuccessStatusCode();
        var preview = (await guest.GetFromJsonAsync<SettlementResponse>(path + "/settlements"))!;
        (await guest.PostAsJsonAsync(path + "/settlements/finalise", new { preview.Mode, preview.PreviewVersion })).EnsureSuccessStatusCode();
        var frozen = await guest.GetStringAsync(path + "/settlements/latest");
        (await guest.PatchAsJsonAsync($"{path}/members/{spot.Id}", new { name = "Renamed" })).EnsureSuccessStatusCode();
        Assert.Equal(frozen, await guest.GetStringAsync(path + "/settlements/latest"));
        await using var db = postgres.NewContext();
        db.Settlements.Add(new SettlementRow
        {
            GroupId = group.Id, FromMembershipId = spot.Id, ToMembershipId = group.MyMembershipId,
            Date = new DateOnly(2026, 12, 25), Amount = 10
        });
        await db.Groups.Where(g => g.Id == group.Id).ExecuteUpdateAsync(s => s.SetProperty(g => g.RequiresReconciliation, true));
        await db.SaveChangesAsync();
        Assert.Equal(HttpStatusCode.Conflict, (await guest.GetAsync(path + "/balances")).StatusCode);
        var review = (await guest.GetFromJsonAsync<DeletionPreview>(reviewPath))!;
        Assert.Equal(new DeletionPreview(group.Id, "Trip", 2, 1, 1, true, 1, review.ReviewVersion), review);
        Assert.Equal(HttpStatusCode.BadRequest, (await Delete(guest, review with { Name = "trip" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Delete(guest, review with { GroupId = other.Id })).StatusCode);
        failure.Reject = true;
        var failed = await Delete(guest, review);
        Assert.Equal(HttpStatusCode.Conflict, failed.StatusCode);
        Assert.Contains("Simulated delete failure", await failed.Content.ReadAsStringAsync());
        failure.Reject = false;
        Assert.Equal(review, await guest.GetFromJsonAsync<DeletionPreview>(reviewPath));
        Assert.Equal(HttpStatusCode.NoContent, (await Delete(guest, review)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.PostAsJsonAsync("/api/claims/pending", invite)).StatusCode);
        Assert.Equal(other, Assert.Single((await guest.GetFromJsonAsync<GroupResponse[]>("/groups"))!));
        Assert.False(await db.Events.AnyAsync(e => e.GroupId == group.Id));
        Assert.False(await db.Settlements.AnyAsync(s => s.GroupId == group.Id));
        Assert.False(await db.Memberships.AnyAsync(m => m.GroupId == group.Id));
        Assert.False(await db.MembershipClaims.AnyAsync(c => c.MembershipId == spot.Id));
    }
}
