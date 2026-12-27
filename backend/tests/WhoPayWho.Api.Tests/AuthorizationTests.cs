using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class AuthorizationTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Only_linked_accounts_can_access_a_group()
    {
        await using var factory = new MailFactory().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var visitor = factory.CreateClient(new() { AllowAutoRedirect = false });
        using var alice = factory.CreateClient();
        using var bob = factory.CreateClient();
        await alice.RegisterAsync("Alice");
        var bobId = await bob.RegisterAsync("Bob");
        var response = await alice.PostAsJsonAsync("/groups", new { name = "Trip" });
        var group = (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<GroupResponse>())!;
        var url = $"/groups/{group.Id}";
        (await alice.PostAsJsonAsync(url + "/members", new { name = "Bob" })).EnsureSuccessStatusCode();
        Assert.Empty((await bob.GetFromJsonAsync<GroupResponse[]>("/groups"))!);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync("/groups")).StatusCode);
        foreach (var suffix in new[] { "", "/members", "/members/00000000-0000-4000-8000-000000000001", "/events", "/events/00000000-0000-4000-8000-000000000001",
            "/balances", "/settlements", "/members/00000000-0000-4000-8000-000000000001/explanation", "/settlements/latest" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync(url + suffix)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await bob.GetAsync(url + suffix)).StatusCode);
        }

        var guest = new { name = "Chris" };
        Assert.Equal(HttpStatusCode.NotFound, (await bob.PostAsJsonAsync(url + "/members", guest)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bob.DeleteAsync(url + "/events/00000000-0000-4000-8000-000000000001")).StatusCode);
        alice.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        Assert.Equal(HttpStatusCode.BadRequest, (await alice.PostAsJsonAsync(url + "/members", guest)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await alice.DeleteAsync(url + "/events/00000000-0000-4000-8000-000000000001")).StatusCode);

        await using var db = postgres.NewContext();
        var linked = db.Memberships.Add(new MembershipRow { GroupId = group.Id, UserId = bobId, Name = "Robert" });
        await db.SaveChangesAsync();
        Assert.Equal(group with { IsCreator = false, MyMembershipId = linked.Entity.Id }, Assert.Single((await bob.GetFromJsonAsync<GroupResponse[]>("/groups"))!));
        Assert.Equal(group with { IsCreator = false, MyMembershipId = linked.Entity.Id }, await bob.GetFromJsonAsync<GroupResponse>(url));
        Assert.Equal(HttpStatusCode.Created, (await bob.PostAsJsonAsync(url + "/members", guest)).StatusCode);
    }
}
