namespace WhoPayWho.Api.Data.Entities;

// Money that one member has actually paid back to another.
public class SettlementRow
{
    public int Id { get; set; }
    public int GroupId { get; set; }
    public int FromMembershipId { get; set; }
    public int ToMembershipId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
}
