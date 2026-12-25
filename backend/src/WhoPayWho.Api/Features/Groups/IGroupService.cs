namespace WhoPayWho.Api.Features.Groups;

public interface IGroupService
{
    Task<List<GroupResponse>> Groups(int userId, CancellationToken ct);
    Task<GroupResponse?> Group(int id, int userId, CancellationToken ct);
    Task<GroupResponse> CreateGroup(CreateGroupRequest request, int userId, string name, CancellationToken ct);
    Task<List<MemberResponse>> Members(int groupId, int userId, CancellationToken ct, int? id = null);
    Task<MemberResponse[]> AddMembers(int groupId, int userId, string[] names, CancellationToken ct);
    Task<MemberResponse?> Rename(int groupId, int userId, int id, CreateNameRequest request, CancellationToken ct);
}
