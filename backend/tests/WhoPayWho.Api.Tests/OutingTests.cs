using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using WhoPayWho.Api.Features.Groups;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Tests;

public class OutingTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Theory]
    [InlineData("Simplified")]
    [InlineData("Direct")]
    public async Task Lunch_and_taxi_settle_to_zero_through_http(string mode)
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        await client.RegisterAsync(mode);

        async Task<T> Create<T>(string path, object body)
        {
            using var response = await client.PostAsJsonAsync(path, body);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<T>())!;
        }

        var group = await Create<GroupResponse>("/groups", new { name = $"Trip {mode}" });
        var url = $"/groups/{group.Id}";
        async Task<int> Join(string name) =>
            (await Create<MemberResponse>($"{url}/members", new { name })).Id;

        var an = Assert.Single((await client.GetFromJsonAsync<MemberResponse[]>($"{url}/members"))!).Id;
        var binh = await Join("Binh");
        var chi = await Join("Chi");
        var dung = await Join("Dung");
        var em = await Join("Em");
        var date = new DateOnly(2026, 12, 17);

        async Task AddEvent(string title, int payer, decimal total, params int[] participants)
        {
            using var response = await client.PostAsJsonAsync($"{url}/events", new
            {
                title, date, total, split = "Equal",
                payments = new[] { new { memberId = payer, amount = total } },
                participants = participants.Select(memberId => new { memberId })
            });
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }

        await AddEvent("Lunch", an, 60, an, binh, chi);
        await AddEvent("Taxi", dung, 30, chi, dung, em);

        var balances = await client.GetFromJsonAsync<BalanceResponse[]>($"{url}/balances");
        Assert.Equal([40m, -20m, -30m, 20m, -10m], balances!.Select(b => b.Balance));
        Assert.Equal(0m, balances!.Sum(b => b.Balance));

        var query = mode == "Direct" ? "?mode=Direct" : "";
        var suggestions = $"{url}/settlements{query}";
        var plan = await client.GetFromJsonAsync<SettlementResponse>(suggestions);
        Assert.Equal(mode, plan!.Mode);
        Transfer[] expected = mode == "Direct"
            ? [new(binh, an, 20), new(chi, an, 20), new(chi, dung, 10), new(em, dung, 10)]
            : [new(chi, an, 30), new(binh, dung, 20), new(em, an, 10)];
        Assert.Equal(expected, plan.Transfers);

        var explanationUrl = $"{url}/members/{binh}/explanation{query}";
        var before = await client.GetFromJsonAsync<Explanation>(explanationUrl);
        Assert.Equal("Lunch", Assert.Single(before!.Events).Title);
        Assert.Equal(mode == "Direct" ? null : Explainer.PayerNote, Assert.Single(before.Transfers).Note);

        foreach (var transfer in plan.Transfers)
            await Create<Repayment>($"{url}/repayments", new { transfer.FromId, transfer.ToId, transfer.Amount, date });

        var final = await client.GetFromJsonAsync<BalanceResponse[]>($"{url}/balances");
        Assert.Equal([an, binh, chi, dung, em], final!.Select(b => b.MemberId));
        Assert.All(final!, b => Assert.Equal(0m, b.Balance));
        Assert.Empty((await client.GetFromJsonAsync<SettlementResponse>(suggestions))!.Transfers);
        var after = await client.GetFromJsonAsync<Explanation>(explanationUrl);
        Assert.Equal(0m, after!.Balance);
        Assert.Equal(20m, Assert.Single(after.Repayments).Amount);
        Assert.Empty(after.Transfers);
    }
}
