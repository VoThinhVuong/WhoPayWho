using WhoPayWho.Core;

namespace WhoPayWho.Api.Data.Entities;

public class GroupRow
{
    public int Id { get; set; }
    public int? CreatorUserId { get; set; }
    public required string Name { get; set; }
    public SettlementMode Mode { get; set; }
    public List<MembershipRow> Memberships { get; set; } = [];
    public List<EventRow> Events { get; set; } = [];
    public List<SettlementRow> Settlements { get; set; } = [];
}
