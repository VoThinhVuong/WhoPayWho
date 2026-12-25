using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Auth;

public sealed class AuthService(AppDbContext db, IPasswordHasher<UserRow> hasher)
{
    public const string UsernameTaken = "That username is taken.";
    public const string InvalidCredentials = "Incorrect username or password.";

    public async Task<AccountResponse?> RegisterAsync(Credentials input, CancellationToken ct)
    {
        var user = new UserRow { Name = input.Username, Kind = "Registered", Login = input.Username.ToUpperInvariant() };
        user.PasswordHash = hasher.HashPassword(user, input.Password);
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_users_login" })
        {
            return null;
        }
        return new AccountResponse(user.Id, user.Name);
    }

    public async Task<AccountResponse?> LoginAsync(Credentials input, CancellationToken ct)
    {
        var login = input.Username.ToUpperInvariant();
        var user = await db.Users.SingleOrDefaultAsync(u => u.Login == login, ct);
        if (user?.PasswordHash is not string hash || user.Kind != "Registered") return null;

        var result = hasher.VerifyHashedPassword(user, hash, input.Password);
        if (result == PasswordVerificationResult.Failed) return null;
        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = hasher.HashPassword(user, input.Password);
            await db.SaveChangesAsync(ct);
        }
        return new AccountResponse(user.Id, user.Name);
    }

    public static Task StartSessionAsync(HttpContext context, AccountResponse account,
        string? guestToken = null, DateTimeOffset? expires = null)
    {
        var identity = new ClaimsIdentity([
            new Claim(ClaimTypes.NameIdentifier, account.Id.ToString()),
            new Claim(ClaimTypes.Name, account.Name),
            new Claim(GuestSessions.KindClaim, account.Kind)
        ], CookieAuthenticationDefaults.AuthenticationScheme);
        if (account.Kind != "Guest") return context.SignInAsync(new ClaimsPrincipal(identity));

        ArgumentNullException.ThrowIfNull(guestToken);
        identity.AddClaim(new Claim(GuestSessions.SessionClaim, guestToken));
        return context.SignInAsync(new ClaimsPrincipal(identity), new AuthenticationProperties
        {
            IsPersistent = true, AllowRefresh = false, ExpiresUtc = expires
        });
    }
}
