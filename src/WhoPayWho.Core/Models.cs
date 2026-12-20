namespace WhoPayWho.Core;

public enum SplitMethod { Equal, Exact, Percentage, Proportional }

public enum SettlementMode { Simplified, Direct }

public record Member(int Id, string Name);

public record Payment(int MemberId, decimal Amount);

// Value: unused (Equal), amount (Exact), percent (Percentage), pre-charge subtotal (Proportional)
public record Participant(int MemberId, decimal Value = 0, int? CoveredBy = null);

public record Event(
    int Id,
    string Title,
    DateOnly Date,
    decimal Total,
    SplitMethod Split,
    IReadOnlyList<Payment> Payments,
    IReadOnlyList<Participant> Participants);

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
