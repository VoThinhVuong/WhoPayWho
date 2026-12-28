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

public record Member(Guid Id, string Name);

public record Payment(Guid MemberId, decimal Amount);

// Value: unused (Equal, Itemized), amount (Exact), percent (Percentage), pre-charge subtotal (Proportional)
public record Participant(Guid MemberId, decimal Value = 0, Guid? CoveredBy = null);

// Something one member ordered for themselves, at its menu price.
public record Item(Guid MemberId, decimal Amount, string Label = "");

// Subtotal is the bill before tax, service or discount. What items leave over is shared by the participants.
public record Itemization(decimal Subtotal, IReadOnlyList<Item> Items);

public record Event(
    Guid Id,
    string Title,
    DateOnly Date,
    decimal Total,
    SplitMethod Split,
    IReadOnlyList<Payment> Payments,
    IReadOnlyList<Participant> Participants,
    Itemization? Itemization = null, decimal? OriginalTotal = null, CurrencyConversion? Conversion = null);

public record Group(
    Guid Id,
    string Name,
    IReadOnlyList<Member> Members,
    IReadOnlyList<Event> Events,
    SettlementMode Mode = SettlementMode.Simplified)
{
    // Older CLI files have no currency and use cents.
    public Currency Currency { get; init; } = Currency.USD;
    public IReadOnlyList<Repayment> Repayments { get; init; } = [];
}

public record Repayment(Guid Id, Guid FromId, Guid ToId, decimal Amount, DateOnly Date)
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

public record Transfer(Guid FromId, Guid ToId, decimal Amount);

public class DomainException(IReadOnlyList<string> errors) : Exception(string.Join(Environment.NewLine, errors))
{
    public IReadOnlyList<string> Errors { get; } = errors;

    public DomainException(string error) : this([error]) { }
}
