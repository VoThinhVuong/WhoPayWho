using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Distributed;
using Npgsql;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Groups;

public static class ClaimEndpoints
{
    private const string Policy = "membership-claims";
    private const string Cookie = "wpw.pending";
    private const string CookiePath = "/api/claims";
    private static readonly TimeSpan PendingLifetime = TimeSpan.FromMinutes(15);

    public static void AddClaimServices(this IServiceCollection services)
    {
        services.AddDistributedMemoryCache();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(Policy, context => RateLimitPartition.GetFixedWindowLimiter(
                context.User.FindFirstValue(ClaimTypes.NameIdentifier) ??
                context.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
        });
    }

    // Mounted inside the authenticated group with its existing membership and CSRF filters.
    public static void MapMemberClaims(this RouteGroupBuilder group)
    {
        var claims = group.MapGroup("/claims").RequireRateLimiting(Policy);
        claims.AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            var db = http.RequestServices.GetRequiredService<AppDbContext>();
            var groupId = Guid.Parse(http.Request.RouteValues["groupId"]!.ToString()!);
            var userId = UserId(http.User);
            if (!await db.Groups.AnyAsync(g => g.Id == groupId && g.CreatorUserId == userId, http.RequestAborted))
                return Results.NotFound();
            return await next(invocation);
        });
        claims.MapGet("", (Guid groupId, AppDbContext db, CancellationToken ct) =>
            db.Memberships.Where(m => m.GroupId == groupId && m.User.Kind == "Placeholder")
                .OrderBy(m => m.Id).Select(m => new
                {
                    m.Id, m.Name,
                    Active = db.MembershipClaims.Any(c => c.MembershipId == m.Id && c.ExpectedUserId == m.UserId &&
                        c.RevokedAt == null && c.ConsumedAt == null && c.ExpiresAt > DateTime.UtcNow)
                }).ToListAsync(ct));
        claims.MapPost("/{memberId:guid}", (Guid groupId, Guid memberId, ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
            ChangeLink(groupId, memberId, UserId(user), false, db, ct));
        claims.MapDelete("/{memberId:guid}", (Guid groupId, Guid memberId, ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
            ChangeLink(groupId, memberId, UserId(user), true, db, ct));
    }

    public static void MapClaims(this WebApplication app)
    {
        var claims = app.MapGroup(CookiePath).RequireRateLimiting(Policy);
        claims.AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(http.Request.Method) &&
                !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return Results.Problem(statusCode: 400, detail: "Refresh this page and try again.",
                    extensions: new Dictionary<string, object?> { ["code"] = "csrf" });
            return await next(invocation);
        });

        claims.MapPost("/pending", Begin);
        claims.MapGet("/pending", Preview).Produces<ClaimPreview>().ProducesProblem(404);
        claims.MapPost("/confirm", Confirm).RequireAuthorization().Produces<ClaimResult>().ProducesProblem(404).ProducesProblem(409);
    }

    // All mutations lock the group before this membership, including concurrent reissues and redemptions.
    private static Task<MembershipRow?> LockMember(AppDbContext db, Guid id, Guid groupId, CancellationToken ct) =>
        db.Memberships.FromSql($"SELECT * FROM memberships WHERE id = {id} AND group_id = {groupId} FOR UPDATE")
            .SingleOrDefaultAsync(ct);

    private static async Task<IResult> ChangeLink(Guid groupId, Guid memberId, Guid creator, bool revoke,
        AppDbContext db, CancellationToken ct)
    {
        var member = await LockMember(db, memberId, groupId, ct);
        if (member == null || !await db.Users.AnyAsync(u => u.Id == member.UserId && u.Kind == "Placeholder", ct))
            return Results.NotFound();

        var now = DateTime.UtcNow;
        var revoked = await db.MembershipClaims.Where(c => c.MembershipId == memberId && c.ConsumedAt == null && c.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.RevokedAt, now), ct);
        if (revoke)
        {
            // ExecuteUpdate bypasses the endpoint filter's SavedChanges hook.
            if (revoked > 0)
                await db.Groups.Where(g => g.Id == groupId)
                    .ExecuteUpdateAsync(set => set.SetProperty(g => g.CalculationVersion, g => g.CalculationVersion + 1), ct);
            return Results.NoContent();
        }

        var token = NewToken();
        var claim = new MembershipClaimRow
        {
            MembershipId = memberId, ExpectedUserId = member.UserId, IssuedByUserId = creator,
            TokenHash = Hash(token), CreatedAt = now, ExpiresAt = now.AddHours(24)
        };
        db.MembershipClaims.Add(claim);
        await db.SaveChangesAsync(ct);
        return Results.Ok(new { Token = token, claim.ExpiresAt });
    }

    public sealed record StartClaim(string? Token);
    public sealed record ConfirmClaim(Guid ClaimId, Guid AccountId, string ReviewVersion);
    public sealed record ClaimPreview(Guid ClaimId, string MemberName, string GroupName, string ReviewVersion);
    public sealed record ClaimResult(Guid GroupId, Guid MemberId);
    private sealed record Spot(Guid ClaimId, Guid GroupId, Guid MemberId, string GroupName, string MemberName)
    {
        public string ReviewVersion => Hash($"{ClaimId}:{GroupName.Length}:{GroupName}{MemberName}");
    }

    private static Task<Spot?> FindSpot(string digest, AppDbContext db, CancellationToken ct) =>
        (from c in db.MembershipClaims
         join m in db.Memberships on c.MembershipId equals m.Id
         join g in db.Groups on m.GroupId equals g.Id
         where c.TokenHash == digest && c.RevokedAt == null && c.ConsumedAt == null && c.ExpiresAt > DateTime.UtcNow
            && c.ExpectedUserId == m.UserId && m.User.Kind == "Placeholder" && c.IssuedByUserId == g.CreatorUserId
         select new Spot(c.Id, g.Id, m.Id, g.Name, m.Name)).SingleOrDefaultAsync(ct);

    private static async Task<IResult> Begin(StartClaim input, HttpContext http, AppDbContext db,
        IDistributedCache cache, IWebHostEnvironment env, CancellationToken ct)
    {
        if (input.Token is not { Length: 43 }) return Invalid();
        var digest = Hash(input.Token);
        if (await FindSpot(digest, db, ct) == null) return Invalid();

        // The browser carries only a short-lived handle through login, never the invitation secret.
        var handle = NewToken();
        await cache.SetStringAsync(CacheKey(handle), digest,
            new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = PendingLifetime }, ct);
        http.Response.Cookies.Append(Cookie, handle, new CookieOptions
        {
            HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = !env.IsDevelopment() || http.Request.IsHttps,
            Path = CookiePath, MaxAge = PendingLifetime
        });
        return Results.NoContent();
    }

    private static async Task<Spot?> Pending(HttpContext http, AppDbContext db, IDistributedCache cache, CancellationToken ct)
    {
        if (http.Request.Cookies[Cookie] is not { Length: 43 } handle) return null;
        var digest = await cache.GetStringAsync(CacheKey(handle), ct);
        return digest == null ? null : await FindSpot(digest, db, ct);
    }

    private static async Task<IResult> Preview(HttpContext http, AppDbContext db, IDistributedCache cache, CancellationToken ct)
    {
        var spot = await Pending(http, db, cache, ct);
        if (spot == null) return Invalid();
        return Results.Ok(new ClaimPreview(spot.ClaimId, spot.MemberName, spot.GroupName, spot.ReviewVersion));
    }

    private static async Task<IResult> Confirm(ConfirmClaim input, HttpContext http, AppDbContext db,
        IDistributedCache cache, CancellationToken ct)
    {
        var userId = UserId(http.User);
        if (input.AccountId != userId) return Results.Problem(statusCode: 409, detail: "Your account changed. Refresh to confirm.",
            extensions: new Dictionary<string, object?> { ["code"] = "account_changed" });
        var spot = await Pending(http, db, cache, ct);
        if (spot == null || spot.ClaimId != input.ClaimId) return Invalid();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var group = await GroupAccess.Lock(db, spot.GroupId, ct);
        if (group == null) return Invalid();
        var member = await LockMember(db, spot.MemberId, spot.GroupId, ct);
        var current = await Pending(http, db, cache, ct);
        if (member == null || current == null || current.ClaimId != input.ClaimId || current.MemberId != member.Id)
            return Invalid();
        if (current.ReviewVersion != input.ReviewVersion)
            throw new ConflictException("The name changed. Review the invitation again.", "claim_changed");
        if (await db.Memberships.AnyAsync(m => m.GroupId == member.GroupId && m.UserId == userId, ct))
            return Duplicate();

        var claim = await db.MembershipClaims.SingleAsync(c => c.Id == spot.ClaimId, ct);
        group.CalculationVersion++;
        member.UserId = userId;
        claim.ConsumedAt = DateTime.UtcNow;
        claim.ConsumedByUserId = userId;
        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_memberships_group_id_user_id" })
        {
            return Duplicate();
        }
        await cache.RemoveAsync(CacheKey(http.Request.Cookies[Cookie]!), ct);
        http.Response.Cookies.Delete(Cookie, new CookieOptions { Path = CookiePath });
        return Results.Ok(new ClaimResult(spot.GroupId, spot.MemberId));
    }

    private static IResult Invalid() => Results.Problem(statusCode: 404,
        detail: "This invitation is unavailable. Reopen your private link or ask the creator for a new one.",
        extensions: new Dictionary<string, object?> { ["code"] = "claim_unavailable" });
    private static IResult Duplicate() => Results.Problem(statusCode: 409,
        detail: "You already have a spot in this group. No changes were made.",
        extensions: new Dictionary<string, object?> { ["code"] = "already_member" });
    private static string NewToken() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string CacheKey(string handle) => "wpw:claim:" + Hash(handle);
    private static Guid UserId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
