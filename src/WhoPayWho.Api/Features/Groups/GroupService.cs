using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public sealed class GroupService(AppDbContext db) : IGroupService
{
    private IQueryable<GroupResponse> GroupRows => db.Groups.OrderBy(g => g.Id)
        .Select(g => new GroupResponse(g.Id, g.Name, g.Mode.ToString()));

    public Task<List<GroupResponse>> Groups(CancellationToken ct) => GroupRows.ToListAsync(ct);

    public Task<GroupResponse?> Group(int id, CancellationToken ct) =>
        db.Groups.Where(g => g.Id == id)
            .Select(g => new GroupResponse(g.Id, g.Name, g.Mode.ToString())).SingleOrDefaultAsync(ct);

    public async Task<GroupResponse> CreateGroup(CreateNameRequest request, CancellationToken ct)
    {
        var group = new GroupRow { Name = Book.RequireName(request.Name) };
        db.Groups.Add(group);
        await db.SaveChangesAsync(ct);
        return new(group.Id, group.Name, group.Mode.ToString());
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
