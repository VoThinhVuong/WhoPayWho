using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

/// <summary>Money already sent between two memberships.</summary>
public sealed record CreateRepaymentRequest(int FromId, int ToId, decimal Amount, DateOnly Date);

/// <summary>Positive means the member is owed money.</summary>
public sealed record BalanceResponse(int MemberId, string Name, decimal Balance);

/// <summary>Suggested transfers, not recorded payments.</summary>
public sealed record SettlementResponse(string Mode, IReadOnlyList<Transfer> Transfers, string? Note);
