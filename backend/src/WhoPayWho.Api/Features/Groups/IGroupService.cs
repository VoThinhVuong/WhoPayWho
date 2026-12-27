namespace WhoPayWho.Api.Features.Groups;

public interface IGroupService
{
    Task<List<GroupResponse>> Groups(Guid userId, CancellationToken ct);
    Task<GroupResponse?> Group(Guid id, Guid userId, CancellationToken ct);
    Task<GroupResponse> CreateGroup(CreateGroupRequest request, Guid userId, string name, CancellationToken ct);
    Task<List<MemberResponse>> Members(Guid groupId, Guid userId, CancellationToken ct, Guid? id = null);
    Task<MemberResponse[]> AddMembers(Guid groupId, Guid userId, string[] names, CancellationToken ct);
    Task<MemberResponse?> Rename(Guid groupId, Guid userId, Guid id, CreateNameRequest request, CancellationToken ct);
}
