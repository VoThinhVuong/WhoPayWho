using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace WhoPayWho.Api.Features.Auth;

public static class GoogleSignIn
{
    private const string Scheme = "Google";
    internal const string Issuer = "https://accounts.google.com";
    private const string Callback = "/api/auth/google/callback";
    private const string LinkSession = "link-session";

    public static void AddGoogleSignIn(this IServiceCollection services, IConfiguration configuration)
    {
        var settings = configuration.GetSection("Authentication:Google");
        var clientId = settings["ClientId"];
        var secret = settings["ClientSecret"];
        var callbackUrl = settings["CallbackUrl"];
        var enabled = !string.IsNullOrWhiteSpace(clientId) &&
            !string.IsNullOrWhiteSpace(secret) &&
            Uri.TryCreate(callbackUrl, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttps || IsHttpLoopback(uri)) &&
            uri.AbsolutePath == Callback &&
            uri.UserInfo == "" && uri.Query == "" && uri.Fragment == "";
        services.AddSingleton(new GoogleStatus(enabled));
        if (!enabled) return;

        services.AddScoped<GoogleAccounts>();
        services.AddAuthentication().AddOpenIdConnect(Scheme, options =>
        {
            options.Authority = Issuer;
            options.ClientId = clientId;
            options.ClientSecret = secret;
            options.CallbackPath = Callback;
            options.RemoteSignOutPath = PathString.Empty; // Only the local, CSRF-checked logout ends a session.
            options.ResponseType = OpenIdConnectResponseType.Code;
            options.ResponseMode = OpenIdConnectResponseMode.Query;
            options.UsePkce = true;
            options.MapInboundClaims = false;
            options.Scope.Add("email");
            options.Events.OnRedirectToIdentityProvider = context =>
            {
                // Use the browser-facing callback even behind the web proxy.
                context.ProtocolMessage.RedirectUri = callbackUrl;
                return Task.CompletedTask;
            };
            options.Events.OnTicketReceived = CompleteAsync;
            options.Events.OnAccessDenied = context =>
            {
                context.HandleResponse();
                context.Response.Redirect(Error(context.Properties?.RedirectUri, "cancelled"));
                return Task.CompletedTask;
            };
            options.Events.OnRemoteFailure = context =>
            {
                context.HandleResponse();
                context.Response.Redirect(Error(context.Properties?.RedirectUri, "invalid"));
                return Task.CompletedTask;
            };
        });
    }

    private static bool IsHttpLoopback(Uri uri) =>
        uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback &&
        (uri.HostNameType is UriHostNameType.IPv4 or UriHostNameType.IPv6 ||
            // Uri normalizes the DNS alias "loopback" to "localhost".
            uri.OriginalString.StartsWith("http://localhost/", StringComparison.OrdinalIgnoreCase) ||
            uri.OriginalString.StartsWith("http://localhost:", StringComparison.OrdinalIgnoreCase));

    private sealed record GoogleStatus(bool Enabled);

    public static void MapGoogleSignIn(this WebApplication app)
    {
        var endpoints = app.MapGroup("/api/auth/google").WithTags("Account");
        endpoints.MapGet("", (GoogleStatus status) => status);
        endpoints.MapPost("", (HttpContext http, IAntiforgery csrf) => StartAsync(http, csrf, link: false));
        endpoints.MapPost("/link", (HttpContext http, IAntiforgery csrf) => StartAsync(http, csrf, link: true));
    }

    private static string Destination(string? value)
    {
        if (value is "/claim" or "/account") return value;
        if (value is null) return "/";
        var match = System.Text.RegularExpressions.Regex.Match(value,
            @"\A/g/(?<id>[a-fA-F0-9-]{36})(/settings|/members|/events/(new|(?<id>[a-fA-F0-9-]{36})(/edit|/duplicate)?)|/settle(/latest|/current/(Direct|Simplified))?|/breakdown/(current/(Direct|Simplified)/(?<id>[a-fA-F0-9-]{36})|latest/(?<id>[a-fA-F0-9-]{36})(/events/(?<id>[a-fA-F0-9-]{36}))?))?\z");
        return match.Success && match.Groups["id"].Captures.All(id => Guid.TryParse(id.ValueSpan, out _))
            ? value : "/";
    }
    private static string Error(string? destination, string code) => $"{Destination(destination)}?googleError={code}";

    private static async Task<IResult> StartAsync(HttpContext http, IAntiforgery csrf, bool link)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (!http.Request.HasFormContentType ||
            !await csrf.IsRequestValidAsync(http))
            return Results.BadRequest();

        var form = await http.Request.ReadFormAsync(http.RequestAborted);
        var destination = Destination(form["returnUrl"]);
        if (!http.RequestServices.GetRequiredService<GoogleStatus>().Enabled)
            return Results.LocalRedirect(Error(destination, "unavailable"));

        var properties = new AuthenticationProperties { RedirectUri = destination };
        if (link)
        {
            if (http.User.FindFirstValue(GuestSessions.SessionClaim) is not { } token)
                return Results.LocalRedirect(Error(destination, "invalid"));
            properties.Items[LinkSession] = GuestSessions.Hash(token);
        }
        else if (http.User.Identity?.IsAuthenticated == true)
            return Results.LocalRedirect(Error(destination, "conflict"));
        return Results.Challenge(properties, [Scheme]);
    }

    // Only run after the OIDC handler finishes validating the token, state and nonce.
    private static async Task CompleteAsync(TicketReceivedContext context)
    {
        context.HandleResponse();
        var http = context.HttpContext;
        http.Response.Headers.CacheControl = "no-store";
        var destination = Destination(context.ReturnUri);
        var profile = context.Principal!;
        var subject = profile.FindFirstValue("sub");
        if (string.IsNullOrWhiteSpace(subject))
        {
            http.Response.Redirect(Error(destination, "invalid"));
            return;
        }

        // Remote handlers run before the usual cookie authentication middleware.
        var cookie = await http.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        var accounts = http.RequestServices.GetRequiredService<GoogleAccounts>();
        var email = profile.FindFirstValue("email");
        AccountResponse? account;
        if (context.Properties!.Items.TryGetValue(LinkSession, out var hash))
        {
            if (cookie.Principal?.FindFirstValue(GuestSessions.SessionClaim) is not { } token ||
                GuestSessions.Hash(token) != hash ||
                !Guid.TryParse(cookie.Principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                http.Response.Redirect(Error(destination, "invalid"));
                return;
            }
            account = await accounts.LinkAsync(userId, hash, subject, email, http.RequestAborted);
        }
        else
        {
            account = cookie.Succeeded ? null : await accounts.LoginAsync(
                subject, profile.FindFirstValue("name"), email, http.RequestAborted);
        }

        if (account == null)
        {
            http.Response.Redirect(Error(destination, "conflict"));
            return;
        }
        await AuthService.StartSessionAsync(http, account);
        http.Response.Redirect(destination);
    }
}
