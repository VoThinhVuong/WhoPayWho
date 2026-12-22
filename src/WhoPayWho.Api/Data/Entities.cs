using WhoPayWho.Core;

namespace WhoPayWho.Api.Data;

// One class per table. The API maps these to Core records before calculating anything.

public class UserRow
{
    public int Id { get; set; }
    public required string Name { get; set; }
}

public class GroupRow
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public SettlementMode Mode { get; set; }
    public List<MembershipRow> Memberships { get; set; } = [];
    public List<EventRow> Events { get; set; } = [];
    public List<SettlementRow> Settlements { get; set; } = [];
}

// A user in a group. Its Id is the member ID that Core uses, including to break ties.
public class MembershipRow
{
    public int Id { get; set; }
    public int GroupId { get; set; }
    public int UserId { get; set; }
    public UserRow User { get; set; } = null!;
    public required string Name { get; set; }
}

public class EventRow
{
    public int Id { get; set; }
    public int GroupId { get; set; }
    public required string Title { get; set; }
    public DateOnly Date { get; set; }
    public decimal Total { get; set; }
    public SplitMethod Split { get; set; }
    public decimal? Subtotal { get; set; }
    public List<EventPaymentRow> Payments { get; set; } = [];
    public List<EventParticipantRow> Participants { get; set; } = [];
    public List<EventItemRow> Items { get; set; } = [];
}

public class EventPaymentRow
{
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Amount { get; set; }
}

// What was entered for a participant. The share itself is calculated by Core, never stored.
public class EventParticipantRow
{
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Value { get; set; }
    public int? CoveredById { get; set; }
}

public class EventItemRow
{
    public int Id { get; set; }
    public int EventId { get; set; }
    public int MembershipId { get; set; }
    public decimal Amount { get; set; }
    public string Label { get; set; } = "";
}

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
