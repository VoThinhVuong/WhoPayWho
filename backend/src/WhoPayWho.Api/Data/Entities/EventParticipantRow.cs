namespace WhoPayWho.Api.Data.Entities;

// What was entered for a participant. The share itself is calculated by Core, never stored.
public class EventParticipantRow
{
    public Guid EventId { get; set; }
    public Guid MembershipId { get; set; }
    public decimal Value { get; set; }
    public Guid? CoveredById { get; set; }
}
