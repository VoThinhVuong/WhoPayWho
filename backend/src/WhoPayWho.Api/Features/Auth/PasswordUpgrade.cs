using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Auth;

public static class PasswordUpgrade
{
    public static void MapPasswordUpgrade(this RouteGroupBuilder auth) =>
        auth.MapPost("/upgrade", UpgradeAsync).RequireAuthorization();

    private static async Task<IResult> UpgradeAsync(Credentials input, HttpContext http,
        AppDbContext db, IPasswordHasher<UserRow> hasher, CancellationToken ct)
    {
        if (http.User.FindFirstValue(GuestSessions.SessionClaim) is not { } token)
            return Results.Problem(statusCode: 409, detail: "Only a guest can upgrade.");
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(input, new ValidationContext(input), errors, true))
            return Results.Problem(statusCode: 400, detail: errors[0].ErrorMessage);

        var id = Guid.Parse(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var hash = GuestSessions.Hash(token);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == id && u.Kind == "Guest", ct);
        if (user is null) return Results.Conflict();

        user.Email = await EmailVerification.Consume(db, input.Email, input.Code, ct);
        user.Login = input.Username.ToUpperInvariant();
        user.PasswordHash = hasher.HashPassword(user, input.Password);
        user.Kind = "Registered";
        try
        {
            await db.SaveChangesAsync(ct);
            if (!await GuestUpgrade.RevokeSessionsAsync(db, id, hash, ct)) return Results.Unauthorized();
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Results.Conflict();
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_users_login" or "ix_users_email" })
        {
            return Results.Problem(statusCode: 409, detail: AuthService.UsernameTaken);
        }

        var account = new AccountResponse(id, user.Name);
        await AuthService.StartSessionAsync(http, account);
        return Results.Ok(account);
    }
}
