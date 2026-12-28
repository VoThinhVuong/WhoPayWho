using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public sealed class GroupService(AppDbContext db) : IGroupService
{
    private IQueryable<GroupResponse> GroupRows(Guid userId, Guid? id = null) => db.Groups
        .Where(g => id == null || g.Id == id)
        .Where(g => g.Memberships.Any(m => m.UserId == userId)).OrderBy(g => g.Id)
        .Select(g => new GroupResponse(g.Id, g.Name, g.Mode.ToString(), g.CreatorUserId == userId,
            g.Memberships.Single(m => m.UserId == userId).Id,
            g.RequiresReconciliation ? null : g.Currency.ToString(), g.RequiresReconciliation, g.CurrencyLockedAt != null, CurrencyEndpoints.Read(g.ExchangeRates)));

    public Task<List<GroupResponse>> Groups(Guid userId, CancellationToken ct) => GroupRows(userId).ToListAsync(ct);

    public Task<GroupResponse?> Group(Guid id, Guid userId, CancellationToken ct) =>
        GroupRows(userId, id).SingleOrDefaultAsync(ct);

    internal static Currency ParseCurrency(string currency) => currency switch
    {
        "VND" => Currency.VND,
        _ => throw new DomainException("Currency must be VND.")
    };

    public async Task<GroupResponse> CreateGroup(CreateGroupRequest request, Guid userId, string name, CancellationToken ct)
    {
        var group = new GroupRow { Currency = ParseCurrency(request.Currency), CreatorUserId = userId, Name = Book.RequireName(request.Name) };
        var creator = new MembershipRow { UserId = userId, Name = name };
        group.Memberships.Add(creator);
        var names = await ValidateNames(request.MemberNames ?? [], ct, creatorName: name);
        RequireCapacity(1 + names.Length);
        group.Memberships.AddRange(names.Select(Placeholder));
        db.Groups.Add(group);
        // One SaveChanges inserts the entire graph atomically, including the new placeholder users.
        await db.SaveChangesAsync(ct);
        return new(group.Id, group.Name, group.Mode.ToString(), true, creator.Id, group.Currency.ToString(), false, false);
    }

    private static MembershipRow Placeholder(string name) =>
        new() { Name = name, User = new UserRow { Name = name } };

    private static void RequireCapacity(long count)
    {
        if (count > int.MaxValue || !GroupCapacity.Allows((int)count))
            throw new ConflictException(GroupCapacity.Message, GroupCapacity.ErrorCode);
    }

    // Use the same ICU collation as the unique index, even for names in a not-yet-saved group.
    // WITH ORDINALITY keeps input indices stable when the caller included blank entries.
    private async Task<string[]> ValidateNames(string[]? input, CancellationToken ct, Guid groupId = default,
        string creatorName = "", Guid excludeId = default)
    {
        var names = (input ?? []).Select(n => n?.Trim() ?? "").ToArray();
        if (names.Length == 0) return [];
        var duplicates = await db.Database.SqlQuery<int>($"""
            WITH entries AS (
                SELECT value COLLATE ignore_case AS name, (ord - 1)::int AS idx,
                    row_number() OVER (PARTITION BY value COLLATE ignore_case ORDER BY ord) AS occurrence
                FROM unnest({names}::text[]) WITH ORDINALITY AS n(value, ord)
                WHERE value <> ''
            )
            SELECT idx AS "Value" FROM entries e
            WHERE occurrence > 1 OR name = {creatorName}
               OR EXISTS (SELECT FROM memberships m WHERE m.group_id = {groupId}
                   AND m.id <> {excludeId} AND m.name = e.name)
            ORDER BY idx
            """).ToArrayAsync(ct);
        if (duplicates.Length > 0)
            throw new ConflictException("That name is already taken in this group.", "duplicate_member", duplicates);
        return names.Where(n => n.Length != 0).ToArray();
    }

    public async Task<List<MemberResponse>> Members(Guid groupId, Guid userId, CancellationToken ct, Guid? id = null)
    {
        var group = await db.Groups.Where(g => g.Id == groupId)
            .Select(g => new { g.CreatorUserId, g.LatestSettlement }).SingleAsync(ct);
        var leader = group.CreatorUserId == userId;
        var frozen = leader ? SettlementService.SnapshotMembers(group.LatestSettlement) : [];
        var members = await db.Memberships.Where(m => m.GroupId == groupId && (id == null || m.Id == id))
            .OrderBy(m => m.Id).Select(m => new
            {
                m.Id, m.Name, m.UserId, Placeholder = m.User.Kind == "Placeholder",
                Used = leader && (m.FirstFinancialUseAt != null ||
                    db.EventPayments.Any(p => p.MembershipId == m.Id) ||
                    db.EventParticipants.Any(p => p.MembershipId == m.Id || p.CoveredById == m.Id) ||
                    db.EventItems.Any(i => i.MembershipId == m.Id) ||
                    db.Settlements.Any(s => s.FromMembershipId == m.Id || s.ToMembershipId == m.Id))
            }).ToListAsync(ct);
        return members.Select(m => new MemberResponse(m.Id, m.Name, m.Placeholder, m.UserId == group.CreatorUserId,
            m.UserId == userId || leader && m.Placeholder,
            leader && m.Placeholder && !m.Used && !frozen.Contains(m.Id))).ToList();
    }

    public async Task<MemberResponse[]> AddMembers(Guid groupId, Guid userId, string[] names, CancellationToken ct)
    {
        var requested = await ValidateNames(names, ct, groupId);
        if (requested.Length == 0) throw new DomainException("Name is required.");
        var count = await db.Memberships.CountAsync(m => m.GroupId == groupId, ct);
        RequireCapacity((long)count + requested.Length);
        var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
        var members = requested.Select(Placeholder).ToList();
        group.Memberships.AddRange(members);
        await db.SaveChangesAsync(ct);
        var creator = group.CreatorUserId == userId;
        return [.. members.Select(m => new MemberResponse(m.Id, m.Name, true, false, creator, creator))];
    }

    public async Task<MemberResponse?> Rename(Guid groupId, Guid userId, Guid id, CreateNameRequest request, CancellationToken ct)
    {
        var member = await db.Memberships.SingleOrDefaultAsync(m => m.GroupId == groupId && m.Id == id, ct);
        if (member == null) return null;
        var current = (await Members(groupId, userId, ct, id)).Single();
        if (!current.CanRename) return current;
        var name = Book.RequireName(request.Name);
        await ValidateNames([name], ct, groupId, excludeId: id);
        member.Name = name;
        await db.SaveChangesAsync(ct);
        return current with { Name = name };
    }
}
