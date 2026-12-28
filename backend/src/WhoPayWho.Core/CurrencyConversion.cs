using System.Numerics;

namespace WhoPayWho.Core;

public sealed record ExchangeRate(string Code, string Name, string Symbol, int DecimalPlaces, int Quantity, decimal VndRate)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public bool Valid => Code is { Length: >= 2 and <= 8 } && Code != "VND" && Code.All(char.IsAsciiLetterUpper)
        && !string.IsNullOrWhiteSpace(Name) && Name.Length <= 64 && !Name.Any(char.IsControl)
        && !string.IsNullOrWhiteSpace(Symbol) && Symbol.Length <= 12 && !Symbol.Any(char.IsControl)
        && DecimalPlaces is >= 0 and <= 4 && Quantity is > 0 and <= 1000000
        && VndRate is > 0 and <= 1000000000 && decimal.Round(VndRate, 8) == VndRate;
}

// Immutable source inputs survive rate changes, removal, and settlement snapshots.
public sealed record CurrencyConversion(ExchangeRate Rate, decimal Total, decimal? OriginalTotal,
    IReadOnlyList<Payment> Payments, IReadOnlyList<Participant> Participants, Itemization? Itemization)
{
    public static Event ToVnd(Event source, ExchangeRate rate)
    {
        if (!rate.Valid) throw new DomainException("Invalid exchange rate.");
        var denominator = (BigInteger)rate.Quantity * 10000 * 100000000;
        BigInteger Numerator(decimal amount) =>
            (BigInteger)(Math.Abs(amount) * 10000) * (BigInteger)(rate.VndRate * 100000000);
        decimal Round(decimal amount) =>
            Math.Sign(amount) * (decimal)((Numerator(amount) + denominator / 2) / denominator);

        // Round the sum once, then assign residual dong by fractional part and membership ID.
        decimal[] Allocate(IEnumerable<(Guid Member, decimal Value)> entries)
        {
            var parts = entries.Select(x => (x.Member, x.Value, Units: Numerator(x.Value))).ToArray();
            var result = parts.Select(x => (decimal)(x.Units / denominator)).ToArray();
            var remaining = Math.Abs(Round(parts.Sum(x => x.Value))) - result.Sum();
            foreach (var i in Enumerable.Range(0, parts.Length)
                .OrderByDescending(i => parts[i].Units % denominator).ThenBy(i => parts[i].Member).Take((int)remaining))
                result[i]++;
            return [.. result.Select((v, i) => v * Math.Sign(parts[i].Value))];
        }

        var paid = Allocate(source.Payments.Select(p => (p.MemberId, p.Amount)));
        var participants = source.Participants;
        if (source.Split is SplitMethod.Exact or SplitMethod.Proportional)
        {
            var values = Allocate(participants.Select(p => (p.MemberId, p.Value)));
            participants = participants.Select((p, i) => p with { Value = values[i] }).ToArray();
        }
        Itemization? bill = null;
        if (source.Itemization is { } items)
        {
            var remainder = items.Subtotal - items.Items.Sum(i => i.Amount);
            var prices = Allocate(items.Items.Select(i => (i.MemberId, i.Amount)).Append((Guid.Empty, remainder)));
            bill = new(Round(items.Subtotal), items.Items.Select((item, i) => item with { Amount = prices[i] }).ToArray());
        }
        return source with
        {
            Conversion = new(rate, source.Total, source.OriginalTotal, source.Payments, source.Participants, source.Itemization),
            Total = Round(source.Total),
            OriginalTotal = source.OriginalTotal is decimal original ? Round(original) : null,
            Payments = source.Payments.Select((p, i) => p with { Amount = paid[i] }).ToArray(),
            Participants = participants,
            Itemization = bill
        };
    }
}
