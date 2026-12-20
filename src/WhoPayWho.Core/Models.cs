namespace WhoPayWho.Core;

public enum SplitMethod { Equal, Exact, Percentage, Proportional, Itemized }

public enum SettlementMode { Simplified, Direct }

public record Member(int Id, string Name);

public record Payment(int MemberId, decimal Amount);

// Value: unused (Equal, Itemized), amount (Exact), percent (Percentage), pre-charge subtotal (Proportional)
public record Participant(int MemberId, decimal Value = 0, int? CoveredBy = null);

// Something one member ordered for themselves, at its menu price.
public record Item(int MemberId, decimal Amount, string Label = "");

// Subtotal is the bill before tax, service or discount. What items leave over is shared by the participants.
public record Itemization(decimal Subtotal, IReadOnlyList<Item> Items);

public record Event(
    int Id,
    string Title,
    DateOnly Date,
    decimal Total,
    SplitMethod Split,
    IReadOnlyList<Payment> Payments,
    IReadOnlyList<Participant> Participants,
    Itemization? Itemization = null);

public record Group(
    int Id,
    string Name,
    IReadOnlyList<Member> Members,
    IReadOnlyList<Event> Events,
    SettlementMode Mode = SettlementMode.Simplified);

public record Transfer(int FromId, int ToId, decimal Amount);

public class DomainException(IReadOnlyList<string> errors) : Exception(string.Join(Environment.NewLine, errors))
{
    public IReadOnlyList<string> Errors { get; } = errors;

    public DomainException(string error) : this([error]) { }
}
