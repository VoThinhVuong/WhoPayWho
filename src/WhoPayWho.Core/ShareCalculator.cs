namespace WhoPayWho.Core;

public static class ShareCalculator
{
    // Share per member for one event. Covering members appear even if they did not participate.
    public static IReadOnlyDictionary<int, decimal> Shares(Event e)
    {
        var shares = e.Split == SplitMethod.Exact
            ? e.Participants.ToDictionary(p => p.MemberId, p => p.Value)
            : SplitByWeight(e);

        foreach (var p in e.Participants.Where(p => p.CoveredBy is not null))
        {
            var by = p.CoveredBy!.Value;
            shares[by] = shares.GetValueOrDefault(by) + shares[p.MemberId];
            shares[p.MemberId] = 0;
        }
        return shares;
    }

    private static Dictionary<int, decimal> SplitByWeight(Event e)
    {
        var sign = Math.Sign(e.Total);
        var totalCents = (Int128)ToCents(Math.Abs(e.Total));
        var weights = e.Split switch
        {
            SplitMethod.Equal => e.Participants.ToDictionary(p => p.MemberId, _ => 1L),
            SplitMethod.Itemized => ItemizedWeights(e.Itemization!, e.Participants),
            _ => e.Participants.ToDictionary(p => p.MemberId, p => ToCents(p.Value)),
        };
        Int128 weightSum = weights.Values.Sum();

        var cents = new Dictionary<int, long>();
        var remainders = new Dictionary<int, Int128>();
        foreach (var (id, weight) in weights)
        {
            var product = totalCents * weight;
            cents[id] = (long)(product / weightSum);
            remainders[id] = product % weightSum;
        }

        var leftover = (long)totalCents - cents.Values.Sum();
        foreach (var id in remainders.OrderByDescending(r => r.Value).ThenBy(r => r.Key).Take((int)leftover).Select(r => r.Key))
            cents[id]++;

        return cents.ToDictionary(c => c.Key, c => sign * c.Value / 100m);
    }

    // Each member's pre-charge subtotal (own items plus an equal part of the shared rest), times the sharer count
    // so the equal part stays whole cents.
    private static Dictionary<int, long> ItemizedWeights(Itemization it, IReadOnlyList<Participant> sharers)
    {
        var n = Math.Max(sharers.Count, 1);
        var shared = ToCents(it.Subtotal) - it.Items.Sum(i => ToCents(i.Amount));
        var weights = sharers.ToDictionary(p => p.MemberId, _ => shared);
        foreach (var item in it.Items)
            weights[item.MemberId] = weights.GetValueOrDefault(item.MemberId) + ToCents(item.Amount) * n;
        return weights;
    }

    private static long ToCents(decimal value) => (long)(value * 100);
}
