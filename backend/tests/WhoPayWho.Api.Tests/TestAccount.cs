using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using System.Net.Http.Json;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Tests;

internal sealed class MailFactory : WebApplicationFactory<Program>, IAccountMail
{
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Inbox = new();
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.ConfigureServices(services => services.AddSingleton<IAccountMail>(this));

    public bool Queue(string email, string code, bool reset)
    {
        Inbox[email] = code;
        return true;
    }

    public static string Read(string email) => Inbox[email];
}

internal static class TestAccount
{
    internal static async Task<Guid> RegisterAsync(this HttpClient client, string username)
    {
        async Task SetToken()
        {
            var csrf = await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
            client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
            client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf!.Token);
        }

        await SetToken();
        var email = $"{Guid.NewGuid():N}@example.org";
        (await client.PostAsJsonAsync("/api/auth/send-verification", new { email })).EnsureSuccessStatusCode();
        using var result = await client.PostAsJsonAsync("/api/auth/register",
            new { username, email, code = MailFactory.Read(email), password = "account test passphrase" });
        var account = await result.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>();
        await SetToken();
        return account!.Id;
    }
}
