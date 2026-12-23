using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public interface ISettlementService
{
    Task<Group?> Load(int groupId, SettlementMode? mode, CancellationToken ct);
    Task<Repayment?> Record(int groupId, CreateRepaymentRequest request, CancellationToken ct);
    Task<Repayment?> GetRepayment(int groupId, int id, CancellationToken ct);
}
