using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Tests;

public class GuestSessionTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private WebApplicationFactory<Program> Factory() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));

    private static async Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null)
    {
        var csrf = await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("X-CSRF-TOKEN", csrf!.Token);
        if (body != null) request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task Persistent_cookie_survives_restart_but_logout_revokes_all_copies()
    {
        await using var factory = Factory();
        using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        var input = new { name = "  Guest user  " };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/auth/guest", input)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post(client, "/api/auth/guest", new { name = " " })).StatusCode);
        var started = await Post(client, "/api/auth/guest", input);
        var account = await started.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>();
        Assert.NotNull(account);
        Assert.Equal("Guest", account.Kind);
        Assert.Equal("Guest user", account.Name);
        var cookie = Assert.Single(started.Headers.GetValues("Set-Cookie"),
            value => value.StartsWith(".AspNetCore.Cookies=", StringComparison.Ordinal));
        foreach (var flag in new[] { "httponly", "samesite=lax", "secure", "expires=" })
            Assert.Contains(flag, cookie, StringComparison.OrdinalIgnoreCase);
        using var reopened = factory.CreateClient(new() { HandleCookies = false });
        reopened.DefaultRequestHeaders.Add("Cookie", cookie.Split(';')[0]);
        Assert.Equal(account, await reopened.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        Assert.Contains("Signed in as Guest user", await client.GetStringAsync("/"));
        Assert.Equal(HttpStatusCode.Conflict, (await Post(client, "/api/auth/guest", input)).StatusCode);
        var other = new { username = "OtherAccount", password = "another valid test password" };
        Assert.Equal(HttpStatusCode.Conflict, (await Post(client, "/api/auth/register", other)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Post(client, "/api/auth/login", other)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Post(client, "/api/auth/logout")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await reopened.GetAsync("/api/auth/me")).StatusCode);
        await using var db = postgres.NewContext();
        var session = await db.GuestSessions.SingleAsync(s => s.UserId == account.Id);
        Assert.NotNull(session.RevokedAt);
        Assert.Equal(TimeSpan.FromDays(90), session.ExpiresAt - session.CreatedAt);
    }

    [Fact]
    public async Task Guest_creator_is_isolated_from_same_named_guest_and_loses_access_on_expiry()
    {
        await using var factory = Factory();
        using var owner = factory.CreateClient();
        using var stranger = factory.CreateClient();
        var guest = new { name = "Robin" };
        var first = await Post(owner, "/api/auth/guest", guest);
        var account = await first.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>();
        var group = (await Post(owner, "/groups", new { name = "Day trip" })).EnsureSuccessStatusCode();
        var path = group.Headers.Location!;
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(path)).StatusCode);
        (await Post(stranger, "/api/auth/guest", guest)).EnsureSuccessStatusCode();
        Assert.Empty((await stranger.GetFromJsonAsync<GroupResponse[]>("/groups"))!);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(path)).StatusCode);

        await using var db = postgres.NewContext();
        var session = await db.GuestSessions.SingleAsync(s => s.UserId == account!.Id);
        session.CreatedAt = DateTime.UtcNow.AddDays(-91);
        session.ExpiresAt = DateTime.UtcNow.AddDays(-1);
        await db.SaveChangesAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await owner.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await owner.GetAsync("/api/auth/me")).StatusCode);
    }
}
