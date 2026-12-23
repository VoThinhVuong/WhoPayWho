namespace WhoPayWho.Api.Data.Entities;

// What was entered for a participant. The share itself is calculated by Core, never stored.
public class EventParticipantRow
{
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Value { get; set; }
    public int? CoveredById { get; set; }
}
