using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public sealed class GroupService(AppDbContext db) : IGroupService
{
    private IQueryable<GroupResponse> GroupRows(int userId, int? id = null) => db.Groups
        .Where(g => id == null || g.Id == id)
        .Where(g => g.Memberships.Any(m => m.UserId == userId)).OrderBy(g => g.Id)
        .Select(g => new GroupResponse(g.Id, g.Name, g.Mode.ToString(), g.CreatorUserId == userId,
            g.Memberships.Single(m => m.UserId == userId).Id,
            g.RequiresReconciliation ? null : g.Currency.ToString(), g.RequiresReconciliation));

    public Task<List<GroupResponse>> Groups(int userId, CancellationToken ct) => GroupRows(userId).ToListAsync(ct);

    public Task<GroupResponse?> Group(int id, int userId, CancellationToken ct) =>
        GroupRows(userId, id).SingleOrDefaultAsync(ct);

    internal static Currency ParseCurrency(string currency) => currency switch
    {
        "VND" => Currency.VND,
        "USD" => Currency.USD,
        _ => throw new DomainException("Currency must be VND or USD.")
    };

    public async Task<GroupResponse> CreateGroup(CreateGroupRequest request, int userId, string name, CancellationToken ct)
    {
        var group = new GroupRow { Currency = ParseCurrency(request.Currency), CreatorUserId = userId, Name = Book.RequireName(request.Name) };
        group.Memberships.Add(new MembershipRow { UserId = userId, Name = name });
        db.Groups.Add(group);
        await db.SaveChangesAsync(ct);
        return new(group.Id, group.Name, group.Mode.ToString(), true, group.Memberships.Single().Id, group.Currency.ToString(), false);
    }

    public Task<List<MemberResponse>?> Members(int groupId, CancellationToken ct) =>
        db.Groups.Where(g => g.Id == groupId)
            .Select(g => g.Memberships.OrderBy(m => m.Id)
                .Select(m => new MemberResponse(m.Id, m.Name)).ToList())
            .SingleOrDefaultAsync(ct);

    public Task<MemberResponse?> Member(int groupId, int id, CancellationToken ct) =>
        db.Memberships.Where(m => m.GroupId == groupId && m.Id == id)
            .Select(m => new MemberResponse(m.Id, m.Name)).SingleOrDefaultAsync(ct);

    public async Task<MemberResponse?> AddMember(int groupId, CreateNameRequest request, CancellationToken ct)
    {
        var name = Book.RequireName(request.Name);
        if (!await db.Groups.AnyAsync(g => g.Id == groupId, ct)) return null;
        var member = new MembershipRow { GroupId = groupId, Name = name, User = new UserRow { Name = name } };
        db.Memberships.Add(member);
        await db.SaveChangesAsync(ct);
        return new(member.Id, name);
    }
}
