using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public delegate SettlementCalculation SettlementCalculator(Group group, CancellationToken ct);
