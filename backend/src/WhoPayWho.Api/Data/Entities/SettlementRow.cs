namespace WhoPayWho.Api.Data.Entities;

// Money that one member has actually paid back to another.
public class SettlementRow
{
    public Guid Id { get; set; }
    public Guid GroupId { get; set; }
    public Guid FromMembershipId { get; set; }
    public Guid ToMembershipId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
}
