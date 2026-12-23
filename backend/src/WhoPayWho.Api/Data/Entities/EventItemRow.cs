namespace WhoPayWho.Api.Data.Entities;

public class EventItemRow
{
    public int Id { get; set; }
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Amount { get; set; }
    public string Label { get; set; } = "";
}
