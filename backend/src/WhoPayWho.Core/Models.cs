namespace WhoPayWho.Core;

public enum SplitMethod { Equal, Exact, Percentage, Proportional, Itemized }

public enum SettlementMode { Simplified, Direct }

public enum Currency { USD, VND }

internal static class CurrencyRules
{
    public static int DecimalPlaces(this Currency currency) => currency switch
    {
        Currency.USD => 2,
        Currency.VND => 0,
        _ => throw new DomainException("Unsupported currency.")
    };
}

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
    SettlementMode Mode = SettlementMode.Simplified)
{
    // Older CLI files have no currency and use cents.
    public Currency Currency { get; init; } = Currency.USD;
    public IReadOnlyList<Repayment> Repayments { get; init; } = [];
}

public record Repayment(int Id, int FromId, int ToId, decimal Amount, DateOnly Date)
{
    public void Validate(IReadOnlyList<Member> members)
    {
        if (FromId == ToId) throw new DomainException("A member cannot repay themselves.");
        if (!members.Any(m => m.Id == FromId) || !members.Any(m => m.Id == ToId))
            throw new DomainException("Both members must belong to the group.");
        if (Amount <= 0 || !EventValidator.HasTwoDecimals(Amount))
            throw new DomainException("Repayment must be positive with at most 2 decimal places.");
        if (Date == default) throw new DomainException("Date is required.");
    }
}

public record Transfer(int FromId, int ToId, decimal Amount);

public class DomainException(IReadOnlyList<string> errors) : Exception(string.Join(Environment.NewLine, errors))
{
    public IReadOnlyList<string> Errors { get; } = errors;

    public DomainException(string error) : this([error]) { }
}
