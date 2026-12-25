using System.Data;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public sealed record DashboardGroup(int Id, string Name, string Currency, int MyMembershipId,
    bool IsCreator, int MemberCount, int UncheckedEventCount, decimal Balance);
public sealed record CurrencyTotals(string Currency, decimal OwedToMe, decimal IOwe);
public sealed record DashboardResponse(DashboardGroup[] Groups, CurrencyTotals[] Totals, int[] GroupsPendingReview);

internal static class Management
{
    private static int UserId(ClaimsPrincipal user) => int.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);

    internal static void MapDashboard(this WebApplication app)
    {
        app.MapGet("/api/dashboard", async (HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            return await Dashboard(UserId(http.User), db, ct);
        }).RequireAuthorization();
    }

    internal static async Task<DashboardResponse> Dashboard(int userId, AppDbContext db, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var rows = await new SettlementService(db).ActiveRows().AsNoTracking()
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
        member.MapPatch("", Update).Produces<GroupResponse>().ProducesProblem(403).ProducesProblem(409);
        member.MapDelete("/members/{id:int}", Remove).Produces(204).ProducesProblem(403).ProducesProblem(409);
    }

    private static async Task<IResult> Update(int groupId, UpdateGroupRequest input, ClaimsPrincipal user,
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
                throw new ConflictException("Currency is locked after the first event.");
            group.Currency = currency;
        }
        await db.SaveChangesAsync(ct);
        return Results.Ok(await service.Group(groupId, UserId(user), ct));
    }

    private static async Task<IResult> Remove(int groupId, int id, ClaimsPrincipal user,
        AppDbContext db, CancellationToken ct)
    {
        var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
        if (group.CreatorUserId != UserId(user)) return Results.Problem(statusCode: 403);
        var member = await db.Memberships.Include(m => m.User)
            .SingleOrDefaultAsync(m => m.Id == id && m.GroupId == groupId, ct);
        if (member == null) return Results.NotFound();
        if (member.User.Kind != "Placeholder" || member.FirstFinancialUseAt != null ||
            SettlementService.ContainsMember(group.LatestSettlement, id) ||
            await db.EventPayments.AnyAsync(p => p.MembershipId == id, ct) ||
            await db.EventParticipants.AnyAsync(p => p.MembershipId == id || p.CoveredById == id, ct) ||
            await db.EventItems.AnyAsync(i => i.MembershipId == id, ct) ||
            await db.Settlements.AnyAsync(s => s.FromMembershipId == id || s.ToMembershipId == id, ct))
            throw new ConflictException("Only unclaimed spots without financial history can be removed.");
        // Membership claims cascade on delete. Claim redemption takes the same group lock.
        db.Memberships.Remove(member);
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
}
