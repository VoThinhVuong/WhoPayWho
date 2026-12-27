using System.Numerics;

namespace WhoPayWho.Core;

public static class ShareCalculator
{
    // Share per member for one event. Covering members appear even if they did not participate.
    public static IReadOnlyDictionary<Guid, decimal> Shares(Event e, Currency currency = Currency.USD)
    {
        var shares = e.Split == SplitMethod.Exact
            ? e.Participants.ToDictionary(p => p.MemberId, p => p.Value)
            : SplitByWeight(e, currency.DecimalPlaces() == 0 ? 1m : 100m);

        foreach (var p in e.Participants.Where(p => p.CoveredBy is not null))
        {
            var by = p.CoveredBy!.Value;
            shares[by] = shares.GetValueOrDefault(by) + shares[p.MemberId];
            shares[p.MemberId] = 0;
        }
        return shares;
    }

    private static Dictionary<Guid, decimal> SplitByWeight(Event e, decimal scale)
    {
        var sign = Math.Sign(e.Total);
        var totalUnits = (long)(Math.Abs(e.Total) * scale);
        var weights = e.Split switch
        {
            SplitMethod.Equal => e.Participants.ToDictionary(p => p.MemberId, _ => BigInteger.One),
            SplitMethod.Itemized => ItemizedWeights(e.Itemization!, e.Participants, scale),
            SplitMethod.Percentage => e.Participants.ToDictionary(p => p.MemberId, p => (BigInteger)(p.Value * 100m)),
            _ => e.Participants.ToDictionary(p => p.MemberId, p => (BigInteger)(p.Value * scale)),
        };
        var weightSum = weights.Values.Aggregate(BigInteger.Zero, (sum, weight) => sum + weight);

        var units = new Dictionary<Guid, long>();
        var remainders = new Dictionary<Guid, BigInteger>();
        foreach (var (id, weight) in weights)
        {
            var product = totalUnits * weight;
            units[id] = (long)(product / weightSum);
            remainders[id] = product % weightSum;
        }

        var leftover = totalUnits - units.Values.Sum();
        foreach (var id in remainders.OrderByDescending(r => r.Value).ThenBy(r => r.Key).Take((int)leftover).Select(r => r.Key))
            units[id]++;

        return units.ToDictionary(c => c.Key, c => sign * c.Value / scale);
    }

    // Each member's pre-charge subtotal (own items plus an equal part of the shared rest), times the sharer count
    // so the equal part stays whole units.
    private static Dictionary<Guid, BigInteger> ItemizedWeights(Itemization it, IReadOnlyList<Participant> sharers, decimal scale)
    {
        var n = Math.Max(sharers.Count, 1);
        var shared = (BigInteger)((it.Subtotal - it.Items.Sum(i => i.Amount)) * scale);
        var weights = sharers.ToDictionary(p => p.MemberId, _ => shared);
        foreach (var item in it.Items)
            weights[item.MemberId] = weights.GetValueOrDefault(item.MemberId) + (BigInteger)(item.Amount * scale) * n;
        return weights;
    }
}
