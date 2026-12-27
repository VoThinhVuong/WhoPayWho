using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Auth;

public sealed record GuestRequest(string? Name);

public static class GuestSessions
{
    public const string KindClaim = "account_kind";
    public const string SessionClaim = "guest_session";

    public static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static void UseGuestSessions(this CookieAuthenticationOptions options)
    {
        options.Events.OnValidatePrincipal = ValidateAsync;
        options.Events.OnSigningOut = context => RevokeAsync(context.HttpContext);
        options.Events.OnSigningIn = context => RevokeAsync(context.HttpContext);
    }

    private static async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var user = context.Principal!;
        if (!user.HasClaim(KindClaim, "Guest"))
        {
            var store = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var key) ||
                !Guid.TryParse(user.FindFirstValue("security_stamp"), out var stamp) ||
                !await store.Users.AnyAsync(u => u.Id == key && u.SecurityStamp == stamp && u.Kind == "Registered",
                    context.HttpContext.RequestAborted))
                context.RejectPrincipal();
            return;
        }
        var http = context.HttpContext;
        // Only the signed cookie lets a guest return. Translate its old user key
        // before checking the session secret, expiry and revocation as usual.
        var migrated = false;
        if (user.Identity is ClaimsIdentity identity &&
            identity.FindFirst(ClaimTypes.NameIdentifier) is { } claim &&
            int.TryParse(claim.Value, out var legacyId))
        {
            identity.RemoveClaim(claim);
            identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, $"00000000-0000-8000-8001-{legacyId:x12}"));
            migrated = true;
        }
        if (user.FindFirstValue(SessionClaim) is string token &&
            Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id))
        {
            var db = http.RequestServices.GetRequiredService<AppDbContext>();
            var digest = Hash(token);
            var now = DateTime.UtcNow;
            if (await db.GuestSessions.AnyAsync(s => s.UserId == id && s.TokenHash == digest &&
                    s.RevokedAt == null && s.ExpiresAt > now &&
                    db.Users.Any(u => u.Id == id && u.Kind == "Guest"), http.RequestAborted))
            {
                if (migrated) context.ShouldRenew = true;
                return;
            }
        }
        context.RejectPrincipal();
    }

    public static async Task RevokeAsync(HttpContext context)
    {
        if (context.User.FindFirstValue(SessionClaim) is not string token) return;
        var digest = Hash(token);
        var db = context.RequestServices.GetRequiredService<AppDbContext>();
        await db.GuestSessions.Where(s => s.TokenHash == digest && s.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.RevokedAt, DateTime.UtcNow), context.RequestAborted);
    }

    public static async Task<IResult> StartAsync(GuestRequest request, HttpContext context, AppDbContext db)
    {
        if (context.User.Identity?.IsAuthenticated == true)
            return Results.Problem(statusCode: 409, detail: "Sign out before starting a new guest account.");
        var name = request.Name?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 64 || name.Any(char.IsControl))
            return Results.Problem(statusCode: 400, detail: "Enter a display name of 1 to 64 characters.");

        var now = DateTime.UtcNow;
        var expires = now.AddDays(90);
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var user = new UserRow { Name = name, Kind = "Guest" };
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        db.Users.Add(user);
        await db.SaveChangesAsync(context.RequestAborted);
        db.GuestSessions.Add(new GuestSessionRow
        {
            UserId = user.Id, TokenHash = Hash(token), CreatedAt = now, ExpiresAt = expires
        });
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        var account = new AccountResponse(user.Id, name, user.Kind);
        await AuthService.StartSessionAsync(context, account, token, expires);
        return Results.Ok(account);
    }
}
