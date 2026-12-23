namespace WhoPayWho.Api.Data.Entities;

public class EventPaymentRow
{
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Amount { get; set; }
}
