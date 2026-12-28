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
        await using var factory = new MailFactory().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        await client.RegisterAsync("Alice");
        Assert.Contains("/groups/{groupId}/events/{id}", await client.GetStringAsync("/openapi/v1.json"));

        async Task<Guid> Add(string url, string name)
        {
            object request = url == "/groups" ? new { name, currency = "VND" } : new { name };
            var response = await client.PostAsJsonAsync(url, request);
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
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
            itemization = new { subtotal = 90m, items = new[] { new { memberId = binh, amount = 15m, label = "tea" } } }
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
        Assert.Equal(90m, saved.GetProperty("originalTotal").GetDecimal());
        Assert.Equal("Itemized", saved.GetProperty("split").GetString());
        Assert.Equal(an, saved.GetProperty("participants")[0].GetProperty("coveredBy").GetGuid());
        Assert.Equal(15m, saved.GetProperty("itemization").GetProperty("items")[0].GetProperty("amount").GetDecimal());
        Assert.Equal(99m, saved.GetProperty("payments")[0].GetProperty("amount").GetDecimal());
        var adjusted = new
        {
            bill.title, bill.date, bill.total, bill.payments, originalTotal = 120m, split = "Proportional",
            participants = new[] { new { memberId = an, value = 40m }, new { memberId = binh, value = 80m } }
        };
        Assert.False((await client.PutAsJsonAsync(location, adjusted with { originalTotal = 119m })).IsSuccessStatusCode);
        (await client.PutAsJsonAsync(location, adjusted)).EnsureSuccessStatusCode();
        saved = await client.GetFromJsonAsync<JsonElement>(location);
        Assert.Equal(120m, saved.GetProperty("originalTotal").GetDecimal());
        Assert.True(!saved.TryGetProperty("itemization", out var items) || items.ValueKind == JsonValueKind.Null);
        Assert.Contains(saved.GetProperty("members").EnumerateArray(), member => member.GetProperty("share").GetDecimal() == 66m);
        var rates = $"/groups/{trip}/currencies/THB";
        var rate = new { code = "THB", name = "Baht", symbol = "฿", quantity = 1, vndRate = 750.5m, decimalPlaces = 2 };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(rates, new { replacement = rate with { vndRate = 0 } })).StatusCode);
        (await client.PutAsJsonAsync(rates, new { replacement = rate })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync(rates, new { replacement = rate })).StatusCode);
        var foreign = new { bill.title, bill.date, bill.total, bill.payments, bill.participants, bill.split, bill.itemization, rate };
        (await client.PutAsJsonAsync(location, foreign)).EnsureSuccessStatusCode();
        saved = await client.GetFromJsonAsync<JsonElement>(location);
        Assert.Equal(74300m, saved.GetProperty("total").GetDecimal());
        Assert.Equal(99m, saved.GetProperty("conversion").GetProperty("total").GetDecimal());
        (await client.PutAsJsonAsync(rates, new { expected = rate })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(url, foreign)).StatusCode);
        (await client.PutAsJsonAsync(location, foreign with { title = "Revised" })).EnsureSuccessStatusCode();
        var settlement = $"/groups/{trip}/settlements";
        var preview = await client.GetFromJsonAsync<JsonElement>(settlement + "?mode=Direct");
        (await client.PostAsJsonAsync(settlement + "/finalise", new
        {
            mode = "Direct", previewVersion = preview.GetProperty("previewVersion").GetString()
        })).EnsureSuccessStatusCode();
        var snapshot = await client.GetFromJsonAsync<JsonElement>(settlement + "/latest");
        var historical = snapshot.GetProperty("events")[0].GetProperty("conversion");
        Assert.Equal(750.5m, historical.GetProperty("rate").GetProperty("vndRate").GetDecimal());
        Assert.Equal(15m, historical.GetProperty("itemization").GetProperty("items")[0].GetProperty("amount").GetDecimal());
        (await client.PatchAsJsonAsync(location + "/accounting", new { isAccountedFor = false })).EnsureSuccessStatusCode();
        var wrong = location.Replace(url, $"/groups/{other}/events");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(wrong)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync(wrong)).StatusCode);
        Assert.Single((await client.GetFromJsonAsync<JsonElement[]>(url))!);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(location)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(location)).StatusCode);
    }
}
