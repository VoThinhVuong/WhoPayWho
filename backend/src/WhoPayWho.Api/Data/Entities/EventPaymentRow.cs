namespace WhoPayWho.Api.Data.Entities;

public class EventPaymentRow
{
    public Guid EventId { get; set; }
    public Guid MembershipId { get; set; }
    public decimal Amount { get; set; }
}
