using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Tests;

public class GoogleSignInTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private const string Callback = "https://localhost/api/auth/google/callback";
    private const string Issuer = "https://accounts.google.com";

    [Theory]
    [InlineData("http://localhost:8080/api/auth/google/callback", true)]
    [InlineData("http://LOCALHOST/api/auth/google/callback", true)]
    [InlineData("http://127.0.0.1:5173/api/auth/google/callback", true)]
    [InlineData("http://[::1]:5173/api/auth/google/callback", true)]
    [InlineData("https://app.example.test/api/auth/google/callback", true)]
    [InlineData("http://app.example.test/api/auth/google/callback", false)]
    [InlineData("http://localhost.example.test/api/auth/google/callback", false)]
    [InlineData("http://loopback/api/auth/google/callback", false)]
    [InlineData("http://192.168.1.1/api/auth/google/callback", false)]
    [InlineData("http://[::]:5173/api/auth/google/callback", false)]
    [InlineData("ftp://localhost/api/auth/google/callback", false)]
    [InlineData("http://localhost/api/auth/google/callback/", false)]
    [InlineData("http://localhost/api/auth/google/Callback", false)]
    [InlineData("http://user@localhost/api/auth/google/callback", false)]
    [InlineData("http://localhost/api/auth/google/callback?extra=1", false)]
    [InlineData("http://localhost/api/auth/google/callback#extra", false)]
    [InlineData("/api/auth/google/callback", false)]
    public async Task Google_callback_requires_https_or_http_loopback(string callback, bool expectedEnabled)
    {
        await using var factory = new MailFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default", postgres.ConnectionString);
            builder.UseSetting("Authentication:Google:ClientId", "test-client");
            builder.UseSetting("Authentication:Google:ClientSecret", "test-secret");
            builder.UseSetting("Authentication:Google:CallbackUrl", callback);
        });
        using var client = factory.CreateClient();
        var status = await client.GetFromJsonAsync<Dictionary<string, bool>>("/api/auth/google");
        Assert.Equal(expectedEnabled, status!["enabled"]);
    }

    [Fact]
    public async Task Missing_client_secret_keeps_Google_optional()
    {
        await using var factory = new MailFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default", postgres.ConnectionString);
            builder.UseSetting("Authentication:Google:ClientSecret", "");
        });
        using var client = factory.CreateClient(new() { AllowAutoRedirect = false });
        var status = await client.GetFromJsonAsync<Dictionary<string, bool>>("/api/auth/google");
        Assert.False(status!["enabled"]);
        var token = await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["__RequestVerificationToken"] = token!.Token
        });
        using var response = await client.PostAsync("/api/auth/google", form);
        Assert.Equal("/?googleError=unavailable", response.Headers.Location?.ToString());
        await client.RegisterAsync("Taylor");
    }

    [Fact]
    public async Task Validated_subject_signs_in_and_only_the_initiating_guest_can_link()
    {
        using var provider = new TestProvider();
        await using var factory = new MailFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default", postgres.ConnectionString);
            builder.UseSetting("Authentication:Google:ClientId", "test-client");
            builder.UseSetting("Authentication:Google:ClientSecret", "test-secret");
            builder.UseSetting("Authentication:Google:CallbackUrl", Callback);
            builder.ConfigureServices(services =>
                services.Configure<OpenIdConnectOptions>("Google", options =>
                {
                    options.Configuration = new OpenIdConnectConfiguration
                    {
                        Issuer = Issuer,
                        AuthorizationEndpoint = Issuer + "/authorize",
                        TokenEndpoint = Issuer + "/token",
                        SigningKeys = { provider.Key }
                    };
                    options.Backchannel = new HttpClient(provider, disposeHandler: false);
                }));
        });
        using var client = factory.CreateClient(new()
        {
            AllowAutoRedirect = false,
            BaseAddress = new Uri("https://localhost")
        });
        async Task<string> Token() => (await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf"))!.Token;
        async Task<string> Start(bool link = false, string destination = "/claim")
        {
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["__RequestVerificationToken"] = await Token(),
                ["returnUrl"] = destination
            });
            using var response = await client.PostAsync("/api/auth/google" + (link ? "/link" : ""), form);
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            var query = QueryHelpers.ParseQuery(response.Headers.Location!.Query);
            Assert.Equal("S256", query["code_challenge_method"].ToString());
            Assert.Equal(Callback, query["redirect_uri"].ToString());
            provider.Nonce = query["nonce"].ToString();
            return QueryHelpers.AddQueryString(Callback, "state", query["state"].ToString());
        }

        async Task<string> Complete(string start, string parameter = "code=test")
        {
            using var response = await client.GetAsync(start + "&" + parameter);
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            return response.Headers.Location!.ToString();
        }

        async Task<HttpResponseMessage> Post(string action)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/" + action);
            request.Headers.Add("X-CSRF-TOKEN", await Token());
            if (action == "guest") request.Content = JsonContent.Create(new { name = "Bob" });
            return (await client.SendAsync(request)).EnsureSuccessStatusCode();
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/auth/google", null)).StatusCode);
        Assert.Equal("/claim?googleError=cancelled", await Complete(await Start(), "error=access_denied"));
        foreach (var path in new[] { "/account", "/g/00000000-0000-4000-8000-000000000001", "/g/00000000-0000-4000-8000-000000000123/members", "/g/00000000-0000-4000-8000-000000000123/settings",
            "/g/00000000-0000-4000-8000-000000000123/settle", "/g/00000000-0000-4000-8000-000000000123/settle/latest", "/g/00000000-0000-4000-8000-000000000123/settle/current/Direct", "/g/00000000-0000-4000-8000-000000000123/settle/current/Simplified",
            "/g/00000000-0000-4000-8000-000000000123/breakdown/current/Direct/00000000-0000-4000-8000-000000000004", "/g/00000000-0000-4000-8000-000000000123/breakdown/current/Simplified/00000000-0000-4000-8000-000000000004",
            "/g/00000000-0000-4000-8000-000000000123/breakdown/latest/00000000-0000-4000-8000-000000000004", "/g/00000000-0000-4000-8000-000000000123/breakdown/latest/00000000-0000-4000-8000-000000000004/events/00000000-0000-4000-8000-002147483647" })
            Assert.Equal(path + "?googleError=cancelled", await Complete(await Start(destination: path), "error=access_denied"));
        foreach (var path in new[] { "//example.org", "/g/00000000-0000-4000-8000-000000000001/../account", "/g/00000000-0000-4000-8000-000000000001?return=https://example.org", "/g/00000000-0000-4000-8000-000000000001/unknown",
            "/g/00000000-0000-4000-8000-000000000001/settle/current", "/g/00000000-0000-4000-8000-000000000001/settle/current/Other", "/g/00000000-0000-4000-8000-000000000001/settle/current/direct", "/g/00000000-0000-4000-8000-000000000001/settle/latest/extra",
            "/g/00000000-0000-4000-8000-000000000001/breakdown/current/Direct", "/g/00000000-0000-4000-8000-000000000001/breakdown/current/direct/2", "/g/00000000-0000-4000-8000-000000000001/breakdown/current/Direct/0",
            "/g/00000000-0000-4000-8000-000000000001/breakdown/current/Direct/2/events/3", "/g/00000000-0000-4000-8000-000000000001/breakdown/latest/2/events",
            "/g/00000000-0000-4000-8000-000000000001/breakdown/latest/2/events/2147483648", "/g/00000000-0000-4000-8000-000000000001/breakdown/latest/2/events/3/edit" })
            Assert.Equal("/?googleError=cancelled", await Complete(await Start(destination: path), "error=access_denied"));
        var invalid = await Start();
        provider.Nonce = "wrong-nonce";
        Assert.Contains("googleError=invalid", await Complete(invalid));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);

        Assert.Equal("/claim", await Complete(await Start()));
        var first = await client.GetFromJsonAsync<AccountResponse>("/api/auth/me");
        Assert.Equal("Registered", first!.Kind);
        await Post("logout");
        provider.Email = "changed@example.test";
        Assert.Equal("/", await Complete(await Start(destination: "https://example.test")));
        Assert.Equal(first, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        await Post("logout");

        var guest = await (await Post("guest")).Content.ReadFromJsonAsync<AccountResponse>();
        Assert.Equal("/claim?googleError=conflict", await Complete(await Start(link: true)));
        Assert.Equal(guest, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        provider.Subject = "new-subject";
        var stale = await Start(link: true);
        await Post("logout");
        var bob = await (await Post("guest")).Content.ReadFromJsonAsync<AccountResponse>();
        Assert.Equal("/claim?googleError=invalid", await Complete(stale));
        Assert.Equal(bob, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));

        Assert.Equal("/claim", await Complete(await Start(link: true)));
        var upgraded = bob! with { Kind = "Registered" };
        Assert.Equal(upgraded, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        await Post("logout");
        Assert.Equal("/claim", await Complete(await Start()));
        Assert.Equal(upgraded, await client.GetFromJsonAsync<AccountResponse>("/api/auth/me"));
        await using var db = postgres.NewContext();
        Assert.Equal(2, await db.ExternalLogins.CountAsync());
        Assert.False(await db.GuestSessions.AnyAsync(s => s.RevokedAt == null));
    }

    // Only the external HTTP call is fake. Real OIDC state, nonce, token validation and cookies run in process.
    private sealed class TestProvider : HttpMessageHandler
    {
        internal readonly SymmetricSecurityKey Key = new(RandomNumberGenerator.GetBytes(64));
        internal string Nonce = "";
        internal string Email = "person@example.test";
        internal string Subject = "first-subject";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var form = QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync(ct));
            Assert.True(form.ContainsKey("code_verifier"));
            Assert.Equal(Callback, form["redirect_uri"].ToString());
            var jwt = new JwtSecurityToken(Issuer, "test-client",
                [new Claim("sub", Subject), new Claim("email", Email), new Claim("nonce", Nonce),
                    new Claim("name", "Taylor"), new Claim("iat", DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),
                        ClaimValueTypes.Integer64)],
                DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(5),
                new SigningCredentials(Key, SecurityAlgorithms.HmacSha256));
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new
                {
                    token_type = "Bearer", access_token = "test", id_token = new JwtSecurityTokenHandler().WriteToken(jwt)
                })
            };
        }
    }
}
