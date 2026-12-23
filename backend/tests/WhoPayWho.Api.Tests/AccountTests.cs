using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Tests;

public class AccountTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    [Fact]
    public async Task Account_round_trip()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient();
        const string password = "test passphrase for An";
        async Task<string> Submit(string handler, string name = "alice", string secret = password)
        {
            var html = await client.GetStringAsync("/");
            var token = Regex.Match(html, """name="__RequestVerificationToken" type="hidden" value="([^"]+)""").Groups[1].Value;
            Assert.NotEmpty(token);
            var response = await client.PostAsync("/?handler=" + handler,
                new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["__RequestVerificationToken"] = token, ["Input.Username"] = name, ["Input.Password"] = secret
                }));
            return await response.EnsureSuccessStatusCode().Content.ReadAsStringAsync();
        }

        Assert.Contains("Signed in as Alice", await Submit("Register", "Alice"));
        Assert.Contains("Create account", await Submit("Logout"));
        Assert.Contains("taken", await Submit("Register"));
        Assert.Contains("Incorrect", await Submit("Login", secret: "wrong password here"));
        Assert.DoesNotContain("Signed in as", await client.GetStringAsync("/"));
        Assert.Contains("Signed in as Alice", await Submit("Login"));
    }

    [Fact]
    public async Task Json_sessions_are_shared_with_Razor_and_tokens_follow_the_identity()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
            b.UseSetting("ConnectionStrings:Default", postgres.ConnectionString));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        const string password = "account test passphrase";
        var input = new { username = "Lin", password };
        async Task<string> GetToken() => (await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf"))!.Token;
        async Task<HttpResponseMessage> Submit(string path, string? token, object? body = null)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/" + path);
            if (token != null) request.Headers.Add("X-CSRF-TOKEN", token);
            if (body != null) request.Content = JsonContent.Create(body);
            return await client.SendAsync(request);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        var guest = await GetToken();
        Assert.Equal(HttpStatusCode.BadRequest, (await Submit("register", null, input)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Submit("login", "invalid", input)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Submit("register", guest, new { username = "Lin", password = "short" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Submit("register", guest, new { username = "!", password })).StatusCode);

        var response = await Submit("register", guest, input);
        var account = await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>();
        Assert.NotNull(account);
        Assert.Equal("Lin", account.Name);
        Assert.True(account.Id > 0);
        Assert.Contains("Signed in as Lin", await client.GetStringAsync("/"));
        Assert.Equal(HttpStatusCode.BadRequest, (await Submit("logout", guest)).StatusCode);
        var me = await client.GetAsync("/api/auth/me");
        Assert.True(me.Headers.CacheControl?.NoStore);
        Assert.Equal(account, await me.Content.ReadFromJsonAsync<AccountResponse>());
        Assert.DoesNotContain("password", await me.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.NoContent, (await Submit("logout", await GetToken())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);

        guest = await GetToken();
        Assert.Equal(HttpStatusCode.Conflict, (await Submit("register", guest, new { username = "lin", password })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Submit("login", guest, new { username = "lin", password = "incorrect password" })).StatusCode);
        var login = await Submit("login", guest, new { username = "lin", password });
        Assert.Equal(account, await login.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>());
        Assert.Equal(account, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
    }
}
