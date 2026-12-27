using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class UpgradeTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Upgrade_keeps_creator_identity_and_revokes_old_cookie()
    {
        await using var factory = new MailFactory().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var taken = factory.CreateClient();
        await taken.RegisterAsync("Taken");
        using var client = factory.CreateClient();
        async Task<HttpResponseMessage> Post(string url, object body)
        {
            var csrf = await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
            using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
            request.Headers.Add("X-CSRF-TOKEN", csrf!.Token);
            return await client.SendAsync(request);
        }
        var guest = await Post("/api/auth/guest", new { name = "Alice" });
        var account = (await guest.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>())!;
        var group = (await (await Post("/groups", new { name = "Trip" })).Content.ReadFromJsonAsync<GroupResponse>())!;
        const string email = "upgrade@example.org";
        (await Post("/api/auth/send-verification", new { email })).EnsureSuccessStatusCode();
        var code = MailFactory.Read(email);
        var password = "long enough test password";
        Assert.Equal(HttpStatusCode.Conflict,
            (await Post("/api/auth/upgrade", new { username = "Taken", password, email, code })).StatusCode);
        Assert.Equal(account, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        var credentials = new { username = "alice123", password, email, code };
        var upgraded = await Post("/api/auth/upgrade", credentials);
        var expected = account with { Kind = "Registered" };
        Assert.Equal(expected, await upgraded.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>());
        using var replay = factory.CreateClient(new() { HandleCookies = false });
        replay.DefaultRequestHeaders.Add("Cookie", guest.Headers.GetValues("Set-Cookie").Single(c =>
            c.StartsWith(".AspNetCore.Cookies=")).Split(';')[0]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await replay.GetAsync("/api/auth/me")).StatusCode);
        await using var db = postgres.NewContext();
        Assert.NotNull((await db.GuestSessions.SingleAsync()).RevokedAt);
        Assert.Equal(account.Id, (await db.Groups.SingleAsync()).CreatorUserId);
        Assert.Equal(HttpStatusCode.NoContent, (await Post("/api/auth/logout", new {})).StatusCode);
        Assert.Equal(expected, await (await Post("/api/auth/login", credentials)).Content.ReadFromJsonAsync<AccountResponse>());
        Assert.Equal(group, Assert.Single((await client.GetFromJsonAsync<GroupResponse[]>("/groups"))!));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/groups/{group.Id}/claims")).StatusCode);
    }
}
