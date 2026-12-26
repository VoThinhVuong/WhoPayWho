using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public interface ISettlementService
{
    Task<Group> Load(int groupId, SettlementMode? mode, CancellationToken ct);
    Task<LiveSettlementResponse> Preview(int groupId, SettlementMode? mode, CancellationToken ct);
    Task<LiveExplanationResponse?> ExplainCurrent(int groupId, int memberId, SettlementMode? mode, CancellationToken ct);
    Task<SettlementSnapshot?> Finalise(int groupId, int userId, FinaliseRequest request, CancellationToken ct);
    Task<SettlementSnapshot?> Latest(int groupId, CancellationToken ct);
}
