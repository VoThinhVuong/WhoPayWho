using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class GroupTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Groups_and_members_are_addressable_and_names_are_scoped()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        await client.RegisterAsync("Alice");
        var spec = await client.GetStringAsync("/openapi/v1.json");
        Assert.Contains("/groups/{groupId}/members/{id}", spec);

        async Task<string> Create(string path, string name)
        {
            var result = await client.PostAsJsonAsync(path, new { name });
            Assert.Equal(HttpStatusCode.Created, result.StatusCode);
            var location = result.Headers.Location!.ToString();
            Assert.Equal(await result.Content.ReadAsStringAsync(), await client.GetStringAsync(location));
            return location;
        }

        var trip = await Create("/groups", " Trip ");
        var dinner = await Create("/groups", "Dinner");
        var groups = await client.GetFromJsonAsync<GroupResponse[]>("/groups");
        Assert.Equal(["Trip", "Dinner"], groups!.Select(g => g.Name));
        Assert.Equal("Simplified", groups![0].Mode);
        var path = $"{trip}/members";
        Assert.Equal("Alice", Assert.Single((await client.GetFromJsonAsync<MemberResponse[]>(path))!).Name);
        var an = await Create(path, " An ");
        Assert.Equal(["Alice", "An"], (await client.GetFromJsonAsync<MemberResponse[]>(path))!.Select(m => m.Name));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(an.Replace(trip, dinner))).StatusCode);
        await Create($"{dinner}/members", "An");
        Assert.NotEqual(trip, await Create("/groups", "Trip"));
        foreach (var (url, name, expected) in new[]
        {
            (path, "AN", HttpStatusCode.Conflict),
            (path, " ", HttpStatusCode.BadRequest),
            ("/groups", "", HttpStatusCode.BadRequest),
            ("/groups/0/members", "An", HttpStatusCode.NotFound)
        })
        {
            var response = await client.PostAsJsonAsync(url, new { name });
            Assert.Equal(expected, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
    }
}
