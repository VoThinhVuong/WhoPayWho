namespace WhoPayWho.Api.Features.Groups;

public interface IGroupService
{
    Task<List<GroupResponse>> Groups(int userId, CancellationToken ct);
    Task<GroupResponse?> Group(int id, int userId, CancellationToken ct);
    Task<GroupResponse> CreateGroup(CreateGroupRequest request, int userId, string name, CancellationToken ct);
    Task<List<MemberResponse>?> Members(int groupId, CancellationToken ct);
    Task<MemberResponse?> Member(int groupId, int id, CancellationToken ct);
    Task<MemberResponse?> AddMember(int groupId, CreateNameRequest request, CancellationToken ct);
}
