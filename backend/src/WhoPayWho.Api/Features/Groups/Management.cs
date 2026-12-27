using System.Data;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public sealed record DashboardGroup(Guid Id, string Name, string Currency, Guid MyMembershipId,
    bool IsCreator, int MemberCount, int UncheckedEventCount, decimal Balance);
public sealed record CurrencyTotals(string Currency, decimal OwedToMe, decimal IOwe);
public sealed record DashboardResponse(DashboardGroup[] Groups, CurrencyTotals[] Totals, Guid[] GroupsPendingReview);

internal static class Management
{
    private static Guid UserId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);

    internal static void MapDashboard(this WebApplication app)
    {
        app.MapGet("/api/dashboard", async (HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            return await Dashboard(UserId(http.User), db, ct);
        }).RequireAuthorization();
    }

    internal static async Task<DashboardResponse> Dashboard(Guid userId, AppDbContext db, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var rows = await SettlementService.ActiveRows(db).AsNoTracking()
            .Where(g => g.Memberships.Any(m => m.UserId == userId)).OrderBy(g => g.Id).ToListAsync(ct);
        await tx.CommitAsync(ct);
        var groups = rows.Where(g => !g.RequiresReconciliation).Select(row =>
        {
            var id = row.Memberships.Single(m => m.UserId == userId).Id;
            var group = SettlementService.ActiveGroup(row);
            return new DashboardGroup(row.Id, row.Name, row.Currency.ToString(), id,
                row.CreatorUserId == userId, group.Members.Count, group.Events.Count,
                BalanceCalculator.Balances(group)[id]);
        }).ToArray();
        return new(groups, [.. groups.GroupBy(g => g.Currency).Select(c => new CurrencyTotals(c.Key,
            c.Sum(g => Math.Max(0, g.Balance)), c.Sum(g => Math.Max(0, -g.Balance))))],
            [.. rows.Where(g => g.RequiresReconciliation).Select(g => g.Id)]);
    }

    internal static void MapManagement(this RouteGroupBuilder member)
    {
        member.MapGet("/deletion-preview", PreviewDeletion).WithMetadata(new AllowPendingReview())
            .Produces<DeletionPreview>().ProducesProblem(403);
        member.MapDelete("", Delete).WithMetadata(new AllowPendingReview())
            .Produces(204).ProducesProblem(400).ProducesProblem(403).ProducesProblem(409);
        member.MapPatch("", Update).Produces<GroupResponse>().ProducesProblem(403).ProducesProblem(409);
        member.MapDelete("/members/{id:guid}", Remove).Produces(204).ProducesProblem(403).ProducesProblem(409);
    }

    private static string ReviewVersion(Guid id, long version) => $"{id}:{version}";

    private static async Task<IResult> PreviewDeletion(Guid groupId, ClaimsPrincipal user,
        AppDbContext db, CancellationToken ct)
    {
        var group = await db.Groups.Where(g => g.Id == groupId)
            .Select(g => new
            {
                g.Name, g.CreatorUserId, g.CalculationVersion, Snapshot = g.LatestSettlement != null,
                Members = g.Memberships.Count, Events = g.Events.Count, Repayments = g.Settlements.Count,
                Invitations = db.MembershipClaims.Count(c => g.Memberships.Any(m => m.Id == c.MembershipId))
            }).SingleAsync(ct);
        if (group.CreatorUserId != UserId(user)) return Results.Problem(statusCode: 403);
        return Results.Ok(new DeletionPreview(groupId, group.Name, group.Members, group.Events,
            group.Invitations, group.Snapshot, group.Repayments, ReviewVersion(groupId, group.CalculationVersion)));
    }

    private static async Task<IResult> Delete(Guid groupId, [Microsoft.AspNetCore.Mvc.FromBody] DeleteGroupRequest input,
        ClaimsPrincipal user, AppDbContext db, CancellationToken ct)
    {
        var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
        if (group.CreatorUserId != UserId(user)) return Results.Problem(statusCode: 403);
        if (input.ReviewVersion != ReviewVersion(groupId, group.CalculationVersion))
            throw new ConflictException("The group changed. Review deletion again.", "stale_review");
        if (!string.Equals(input.ConfirmationName, group.Name, StringComparison.Ordinal))
            return Results.Problem(statusCode: 400, detail: "Enter the exact group name.",
                extensions: new Dictionary<string, object?> { ["code"] = "confirmation_mismatch" });
        // PostgreSQL cascades from this group to financial rows, memberships and their invitations.
        // Users are principals of memberships and survive deletion.
        db.Groups.Remove(group);
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Update(Guid groupId, UpdateGroupRequest input, ClaimsPrincipal user,
        AppDbContext db, IGroupService service, CancellationToken ct)
    {
        var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
        if (group.CreatorUserId != UserId(user)) return Results.Problem(statusCode: 403);
        if (input.Name == null && input.Currency == null) throw new DomainException("Provide a name or currency.");
        if (input.Name != null) group.Name = Book.RequireName(input.Name);
        if (input.Currency != null)
        {
            var currency = GroupService.ParseCurrency(input.Currency);
            if (group.CurrencyLockedAt != null && group.Currency != currency)
                throw new ConflictException("Currency is locked after the first event.", "currency_locked");
            group.Currency = currency;
        }
        await db.SaveChangesAsync(ct);
        return Results.Ok(await service.Group(groupId, UserId(user), ct));
    }

    private static async Task<IResult> Remove(Guid groupId, Guid id, ClaimsPrincipal user,
        AppDbContext db, IGroupService service, CancellationToken ct)
    {
        var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
        if (group.CreatorUserId != UserId(user)) return Results.Problem(statusCode: 403);
        var member = await db.Memberships
            .SingleOrDefaultAsync(m => m.Id == id && m.GroupId == groupId, ct);
        if (member == null) return Results.NotFound();
        if (!(await service.Members(groupId, UserId(user), ct, id)).Single().CanRemove)
            throw new ConflictException("Only unclaimed spots without financial history can be removed.", "member_protected");
        // Membership claims cascade on delete. Claim redemption takes the same group lock.
        db.Memberships.Remove(member);
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
}
