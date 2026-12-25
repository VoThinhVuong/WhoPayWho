using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace WhoPayWho.Api.Tests;

public class EventTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Itemized_event_round_trips_and_can_only_be_removed_from_its_group()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        await client.RegisterAsync("Alice");
        Assert.Contains("/groups/{groupId}/events/{id}", await client.GetStringAsync("/openapi/v1.json"));

        async Task<int> Add(string url, string name)
        {
            object request = url == "/groups" ? new { name, currency = "USD" } : new { name };
            var response = await client.PostAsJsonAsync(url, request);
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
        }

        var trip = await Add("/groups", "Trip");
        var other = await Add("/groups", "Other");
        var an = await Add($"/groups/{trip}/members", "An");
        var binh = await Add($"/groups/{trip}/members", "Binh");
        var outsider = await Add($"/groups/{other}/members", "Chi");
        var url = $"/groups/{trip}/events";
        var bill = new
        {
            title = "Dinner", date = "2026-12-17", total = 99m, split = "Itemized",
            payments = new[] { new { memberId = an, amount = 99m } },
            participants = new[] { new { memberId = binh, coveredBy = an } },
            itemization = new { subtotal = 90m, items = new[] { new { memberId = binh, amount = 15.50m, label = "tea" } } }
        };
        foreach (var invalid in new[]
        {
            bill with { total = 98m },
            bill with { participants = [new { memberId = binh, coveredBy = outsider }] },
            bill with { payments = [null!] },
            bill with { split = "unknown" }
        })
        {
            var rejected = await client.PostAsJsonAsync(url, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("application/problem+json", rejected.Content.Headers.ContentType?.MediaType);
        }
        Assert.Empty((await client.GetFromJsonAsync<JsonElement[]>(url))!);
        var created = await client.PostAsJsonAsync(url, bill);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var location = created.Headers.Location!.ToString();
        var saved = await client.GetFromJsonAsync<JsonElement>(location);
        Assert.Equal("Itemized", saved.GetProperty("split").GetString());
        Assert.Equal(an, saved.GetProperty("participants")[0].GetProperty("coveredBy").GetInt32());
        Assert.Equal(15.50m, saved.GetProperty("itemization").GetProperty("items")[0].GetProperty("amount").GetDecimal());
        Assert.Equal(99m, saved.GetProperty("payments")[0].GetProperty("amount").GetDecimal());
        var wrong = location.Replace(url, $"/groups/{other}/events");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(wrong)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync(wrong)).StatusCode);
        Assert.Single((await client.GetFromJsonAsync<JsonElement[]>(url))!);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(location)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(location)).StatusCode);
    }
}
