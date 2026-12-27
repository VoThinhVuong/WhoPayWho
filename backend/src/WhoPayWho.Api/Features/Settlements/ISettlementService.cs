using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public interface ISettlementService
{
    Task<Group> Load(Guid groupId, SettlementMode? mode, CancellationToken ct);
    Task<LiveSettlementResponse> Preview(Guid groupId, SettlementMode? mode, CancellationToken ct);
    Task<LiveExplanationResponse?> ExplainCurrent(Guid groupId, Guid memberId, SettlementMode? mode, CancellationToken ct);
    Task<SettlementSnapshot?> Finalise(Guid groupId, Guid userId, FinaliseRequest request, CancellationToken ct);
    Task<SettlementSnapshot?> Latest(Guid groupId, CancellationToken ct);
}
