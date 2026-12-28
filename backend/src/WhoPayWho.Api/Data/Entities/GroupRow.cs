using WhoPayWho.Core;

namespace WhoPayWho.Api.Data.Entities;

public class GroupRow
{
    public Guid Id { get; set; }
    public string? ExchangeRates { get; set; }
    public Guid? CreatorUserId { get; set; }
    public required string Name { get; set; }
    public SettlementMode Mode { get; set; }
    public List<MembershipRow> Memberships { get; set; } = [];
    public List<EventRow> Events { get; set; } = [];
    public List<SettlementRow> Settlements { get; set; } = [];
    public Currency Currency { get; set; } = Currency.VND;
    public DateTimeOffset? CurrencyLockedAt { get; set; }
    public long CalculationVersion { get; set; }
    public string? LatestSettlement { get; set; }
    public DateTimeOffset? SettledAt { get; set; }
    public bool RequiresReconciliation { get; set; }
}
