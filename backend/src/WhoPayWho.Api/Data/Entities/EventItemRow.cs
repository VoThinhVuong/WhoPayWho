namespace WhoPayWho.Api.Data.Entities;

public class EventItemRow
{
    public Guid Id { get; set; }
    public Guid EventId { get; set; }
    public Guid MembershipId { get; set; }
    public decimal Amount { get; set; }
    public string Label { get; set; } = "";
}
