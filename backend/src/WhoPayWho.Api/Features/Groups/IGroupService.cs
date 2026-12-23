namespace WhoPayWho.Api.Features.Groups;

public interface IGroupService
{
    Task<List<GroupResponse>> Groups(CancellationToken ct);
    Task<GroupResponse?> Group(int id, CancellationToken ct);
    Task<GroupResponse> CreateGroup(CreateNameRequest request, CancellationToken ct);
    Task<List<MemberResponse>?> Members(int groupId, CancellationToken ct);
    Task<MemberResponse?> Member(int groupId, int id, CancellationToken ct);
    Task<MemberResponse?> AddMember(int groupId, CreateNameRequest request, CancellationToken ct);
}
