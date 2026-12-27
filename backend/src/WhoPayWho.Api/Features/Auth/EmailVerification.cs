using System.Net;
using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Threading.Channels;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Auth;

public interface IAccountMail
{
    bool Queue(string email, string code, bool reset);
}

internal sealed class SmtpAccountMail(IConfiguration config, ILogger<SmtpAccountMail> logger)
    : BackgroundService, IAccountMail
{
    private readonly Channel<(string Email, string Code, bool Reset)> queue =
        Channel.CreateBounded<(string, string, bool)>(100);

    public bool Queue(string email, string code, bool reset) =>
        !string.IsNullOrWhiteSpace(config["Smtp:Host"]) && !string.IsNullOrWhiteSpace(config["Smtp:From"]) &&
        queue.Writer.TryWrite((email, code, reset));

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await foreach (var item in queue.Reader.ReadAllAsync(ct))
        {
            try
            {
                using var smtp = new SmtpClient(config["Smtp:Host"], config.GetValue("Smtp:Port", 587))
                {
                    EnableSsl = true,
                    Credentials = new NetworkCredential(config["Smtp:Username"], config["Smtp:Password"])
                };
                var purpose = item.Reset ? "password reset" : "email verification";
                using var message = new MailMessage(config["Smtp:From"]!, item.Email, $"WhoPayWho {purpose}",
                    $"Your {purpose} code is {item.Code}. It expires in 15 minutes. If you did not request it, ignore this email.");
                await smtp.SendMailAsync(message, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogError("Account email delivery failed ({Type})", ex.GetType().Name);
            }
        }
    }
}

public record EmailRequest(string Email);
public record CodeRequest(string Email, string Code, string Password);

internal static class EmailVerification
{
    private const string Invalid = "Invalid or expired email code.";

    private static string Normalize(string? input)
    {
        var email = input?.Trim();
        if (email is not { Length: > 0 and <= 254 } || email.Any(char.IsControl) ||
            !MailAddress.TryCreate(email, out var address) || address.Address != email || !address.Host.Contains('.'))
            throw new DomainException("Enter a valid email address.");
        return email.ToLowerInvariant();
    }

    public static async Task<IResult> Send(EmailRequest request, bool reset, AppDbContext db,
        IAccountMail mail, CancellationToken ct)
    {
        var email = Normalize(request.Email);
        var now = DateTime.UtcNow;
        var codes = db.Set<EmailCode>();
        await codes.Where(c => c.ExpiresAt <= now).ExecuteDeleteAsync(ct);
        var stamp = reset ? await db.Users.Where(u => u.Email == email && u.PasswordHash != null)
            .Select(u => (Guid?)u.SecurityStamp).SingleOrDefaultAsync(ct) : null;
        // Keep the same database work and HTTP response for an unknown address.
        var eligible = !reset || stamp != null;
        if (!eligible) stamp = Guid.NewGuid();

        var code = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        codes.Add(new EmailCode { Email = email, Digest = GuestSessions.Hash(code),
            ResetStamp = stamp, ExpiresAt = now.AddMinutes(15) });
        await db.SaveChangesAsync(ct);
        if (eligible && !mail.Queue(email, code, reset) && !reset) return Results.StatusCode(503);
        return Results.NoContent();
    }

    private static IQueryable<EmailCode> Matching(AppDbContext db, string email, string? code)
    {
        var digest = GuestSessions.Hash(code?.Trim().ToUpperInvariant() ?? "");
        return db.Set<EmailCode>().Where(c => c.Email == email && c.Digest == digest && c.ExpiresAt > DateTime.UtcNow);
    }

    internal static async Task<string> Consume(AppDbContext db, string? address, string? code, CancellationToken ct)
    {
        var email = Normalize(address);
        if (await Matching(db, email, code).Where(c => c.ResetStamp == null).ExecuteDeleteAsync(ct) != 1)
            throw new DomainException(Invalid);
        return email;
    }

    public static async Task<IResult> Attach(CodeRequest input, ClaimsPrincipal principal, AppDbContext db,
        IPasswordHasher<UserRow> hasher, CancellationToken ct)
    {
        var id = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleAsync(u => u.Id == id, ct);
        if (user.PasswordHash == null || user.Email != null || string.IsNullOrEmpty(input.Password) ||
            hasher.VerifyHashedPassword(user, user.PasswordHash, input.Password) == PasswordVerificationResult.Failed)
            return Results.BadRequest();
        user.Email = await Consume(db, input.Email, input.Code, ct);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { ConstraintName: "ix_users_email" })
        {
            return Results.Conflict();
        }
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    public static async Task<IResult> Reset(CodeRequest input, AppDbContext db, IPasswordHasher<UserRow> hasher,
        CancellationToken ct)
    {
        if (input.Password is not { Length: >= 15 and <= 128 } || string.IsNullOrWhiteSpace(input.Password))
            return Results.BadRequest();
        var email = Normalize(input.Email);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email && u.PasswordHash != null, ct);
        if (user == null || await Matching(db, email, input.Code).Where(c => c.ResetStamp == user.SecurityStamp)
            .ExecuteDeleteAsync(ct) != 1) throw new DomainException(Invalid);
        user.PasswordHash = hasher.HashPassword(user, input.Password);
        user.SecurityStamp = Guid.NewGuid();
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.BadRequest(); }
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }
}
