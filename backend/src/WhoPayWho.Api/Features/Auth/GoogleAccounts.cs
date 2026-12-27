using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Auth;

internal sealed class GoogleAccounts(AppDbContext db)
{
    private IQueryable<ExternalLoginRow> Identity(string subject) =>
        db.ExternalLogins.Where(x => x.Issuer == GoogleSignIn.Issuer && x.Subject == subject);

    private Task<AccountResponse?> FindAsync(string subject, CancellationToken ct) =>
        Identity(subject).Select(x => new AccountResponse(x.UserId, x.User.Name, x.User.Kind))
            .SingleOrDefaultAsync(ct);

    public async Task<AccountResponse?> LoginAsync(
        string subject, string? name, string? email, CancellationToken ct)
    {
        if (await FindAsync(subject, ct) is { } known) return known;
        var user = new UserRow { Kind = "Registered", Name = string.IsNullOrWhiteSpace(name) ? "Google user" : name.Trim() };
        db.ExternalLogins.Add(new ExternalLoginRow
        {
            User = user, Issuer = GoogleSignIn.Issuer, Subject = subject, Email = email
        });
        try
        {
            await db.SaveChangesAsync(ct);
            return new AccountResponse(user.Id, user.Name);
        }
        catch (DbUpdateException e) when (IsDuplicate(e))
        {
            // A concurrent first login can win the unique issuer/subject insert.
            return await FindAsync(subject, ct);
        }
    }

    public async Task<AccountResponse?> LinkAsync(
        Guid userId, string sessionHash, string subject, string? email, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId && u.Kind == "Guest", ct);
        if (user == null || await Identity(subject).AnyAsync(ct)) return null;

        user.Kind = "Registered";
        db.ExternalLogins.Add(new ExternalLoginRow
        {
            User = user, Issuer = GoogleSignIn.Issuer, Subject = subject, Email = email
        });
        try
        {
            await db.SaveChangesAsync(ct);
            if (!await GuestUpgrade.RevokeSessionsAsync(db, userId, sessionHash, ct)) return null;
            await tx.CommitAsync(ct);
            return new AccountResponse(user.Id, user.Name);
        }
        catch (DbUpdateConcurrencyException) { return null; }
        catch (DbUpdateException e) when (IsDuplicate(e)) { return null; }
    }

    private static bool IsDuplicate(DbUpdateException e) =>
        e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
