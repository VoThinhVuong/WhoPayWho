using System.Net.Http.Json;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Tests;

internal static class TestAccount
{
    internal static async Task<int> RegisterAsync(this HttpClient client, string username)
    {
        async Task SetToken()
        {
            var csrf = await client.GetFromJsonAsync<CsrfResponse>("/api/auth/csrf");
            client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
            client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf!.Token);
        }

        await SetToken();
        using var result = await client.PostAsJsonAsync("/api/auth/register",
            new { username, password = "account test passphrase" });
        var account = await result.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<AccountResponse>();
        await SetToken();
        return account!.Id;
    }
}
