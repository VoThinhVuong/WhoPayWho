using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Tests;

public class SettlementTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Overpayment_reverses_debt_and_is_visible_in_the_explanation()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        var userId = await client.RegisterAsync("Alice");
        await using var db = postgres.NewContext();
        var an = new MembershipRow { Name = "An", UserId = userId };
        var binh = new MembershipRow { Name = "Binh", User = new UserRow { Name = "Binh" } };
        var group = new GroupRow { Name = "Dinner", Memberships = [an, binh] };
        db.Groups.Add(group);
        await db.SaveChangesAsync();
        var date = new DateOnly(2026, 12, 23);
        db.Events.Add(new EventRow
        {
            GroupId = group.Id, Title = "Lunch", Date = date, Total = 40,
            Payments = [new() { MembershipId = an.Id, Amount = 40 }],
            Participants = [new() { MembershipId = an.Id }, new() { MembershipId = binh.Id }]
        });
        await db.SaveChangesAsync();
        var url = $"/groups/{group.Id}";
        var request = new CreateRepaymentRequest(binh.Id, an.Id, 25, date);
        foreach (var invalid in new[] { request with { Amount = 0 }, request with { Amount = 1.001m },
            request with { ToId = binh.Id }, request with { FromId = 0 } })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"{url}/repayments", invalid)).StatusCode);

        var created = await client.PostAsJsonAsync($"{url}/repayments", request);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var payment = await client.GetFromJsonAsync<Repayment>(created.Headers.Location);
        Assert.Equal(25m, payment!.Amount);
        var balances = await client.GetFromJsonAsync<BalanceResponse[]>($"{url}/balances");
        Assert.Equal(0m, balances!.Sum(b => b.Balance));
        Assert.Equal(-5m, balances!.Single(b => b.MemberId == an.Id).Balance);
        foreach (var mode in new[] { "Simplified", "Direct" })
        {
            var result = await client.GetFromJsonAsync<SettlementResponse>($"{url}/settlements?mode={mode}");
            Assert.Equal(mode, result!.Mode);
            Assert.Equal(new Transfer(an.Id, binh.Id, 5), Assert.Single(result.Transfers));
        }
        var explanation = await client.GetFromJsonAsync<Explanation>($"{url}/members/{binh.Id}/explanation");
        Assert.Equal(5m, explanation!.Balance);
        Assert.Equal(payment, Assert.Single(explanation.Repayments));
        Assert.Equal(-20m, Assert.Single(explanation.Events).Net);
    }
}
