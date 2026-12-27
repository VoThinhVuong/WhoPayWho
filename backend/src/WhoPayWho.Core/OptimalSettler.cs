using System.Numerics;

namespace WhoPayWho.Core;

public sealed class OptimalSettler : ISettler
{
    public IReadOnlyList<Transfer> Settle(Group group) => Explainer.Calculate(group with
    {
        Mode = SettlementMode.Simplified
    }).Transfers;

    internal static IReadOnlyList<Transfer> Match(IReadOnlyDictionary<Guid, decimal> balances,
        IReadOnlyList<Transfer> direct, Currency currency, CancellationToken cancellationToken)
    {
        GroupCapacity.Validate(balances.Count);
        cancellationToken.ThrowIfCancellationRequested();
        var members = balances.Where(b => b.Value != 0).OrderBy(b => b.Key).ToArray();
        if (members.Length == 0) return [];

        var values = members.Select(m => m.Value).ToArray();
        var order = FindOrder(values, currency, cancellationToken);
        var original = direct.ToDictionary(t => (t.FromId, t.ToId), t => t.Amount);
        var remaining = new Dictionary<(Guid, Guid), decimal>(original);
        var block = new List<KeyValuePair<Guid, decimal>>();
        var candidate = new List<Transfer>();
        foreach (var (index, endsBlock) in order)
        {
            block.Add(members[index]);
            if (!endsBlock) continue;
            MatchBlock(block, remaining, original, candidate);
            block.Clear();
        }

        var best = InTransferOrder(candidate);
        var minimum = members.Length - order.Count(member => member.EndsBlock);
        if (best.Length != minimum)
            throw new SettlementCalculationException("The optimal settlement could not be reconstructed.");

        var greedy = GreedySettler.Match(balances);
        foreach (var plan in new[] { direct, greedy })
        {
            if (plan.Count != minimum || plan.Any(t => balances[t.FromId] >= 0 || balances[t.ToId] <= 0))
                continue;
            var other = InTransferOrder(plan);
            if (Prefer(other, best, original)) best = other;
        }
        return Array.AsReadOnly(best);
    }

    private static (int Index, bool EndsBlock)[] FindOrder(decimal[] values, Currency currency,
        CancellationToken cancellationToken)
    {
        var scale = currency.DecimalPlaces() == 0 ? 1m : 100m;
        var room = long.MaxValue / scale;
        foreach (var value in values)
        {
            room -= Math.Abs(value);
            if (room < 0 || decimal.Round(value, currency.DecimalPlaces()) != value)
                return FindWideOrder(values, cancellationToken);
        }
        return FindOrder(values.Select(v => (long)(v * scale)).ToArray(), cancellationToken);
    }

    private static (int Index, bool EndsBlock)[] FindWideOrder(decimal[] values, CancellationToken cancellationToken)
    {
        var parts = values.Select(decimal.GetBits).ToArray();
        var scale = parts.Max(bits => (bits[3] >> 16) & 0xff);
        var units = parts.Select(bits =>
        {
            var coefficient = (BigInteger)(uint)bits[0] + ((BigInteger)(uint)bits[1] << 32) +
                ((BigInteger)(uint)bits[2] << 64);
            var exponent = scale - ((bits[3] >> 16) & 0xff);
            return Math.Sign(bits[3]) < 0 ? -coefficient * BigInteger.Pow(10, exponent)
                : coefficient * BigInteger.Pow(10, exponent);
        }).ToArray();
        // With a common scale and a 96-bit coefficient bound every decimal sum is exact.
        var limit = (BigInteger.One << 96) - 1;
        var magnitude = units.Aggregate(BigInteger.Zero, (sum, value) => sum + BigInteger.Abs(value));
        return magnitude <= limit
            ? FindOrder(values, cancellationToken)
            : FindOrder(units, cancellationToken);
    }

    private static (int Index, bool EndsBlock)[] FindOrder<T>(T[] values, CancellationToken cancellationToken)
        where T : INumber<T>
    {
        if (values.Aggregate(T.Zero, (sum, value) => sum + value) != T.Zero)
            throw new SettlementCalculationException("Group balances do not sum to zero.");
        var size = 1 << values.Length;
        var sums = new T[size];
        // Each zero-sum prefix adds a block. The best predecessor considers every
        // possible last member, and the lowest stable ID breaks predecessor ties.
        var best = new byte[size];
        var parents = new byte[size];
        sums[0] = T.Zero;
        for (var mask = 1; mask < size; mask++)
        {
            if ((mask & 1023) == 0) cancellationToken.ThrowIfCancellationRequested();
            var lowest = BitOperations.TrailingZeroCount(mask);
            sums[mask] = sums[mask & (mask - 1)] + values[lowest];
            var predecessorBest = -1;
            for (var bits = mask; bits != 0; bits &= bits - 1)
            {
                var bit = BitOperations.TrailingZeroCount(bits);
                var score = best[mask ^ (1 << bit)];
                if (score <= predecessorBest) continue;
                predecessorBest = score;
                parents[mask] = (byte)bit;
            }
            best[mask] = (byte)(predecessorBest + (sums[mask] == T.Zero ? 1 : 0));
        }

        var order = new (int, bool)[values.Length];
        var current = size - 1;
        for (var i = order.Length - 1; i >= 0; i--)
        {
            var bit = parents[current];
            order[i] = (bit, sums[current] == T.Zero);
            current ^= 1 << bit;
        }
        return order;
    }

    private static void MatchBlock(List<KeyValuePair<Guid, decimal>> block,
        Dictionary<(Guid, Guid), decimal> remaining, Dictionary<(Guid, Guid), decimal> original,
        List<Transfer> transfers)
    {
        var debtors = block.Where(b => b.Value < 0).ToDictionary(b => b.Key, b => -b.Value);
        var creditors = block.Where(b => b.Value > 0).ToDictionary(b => b.Key, b => b.Value);
        while (debtors.Count > 0)
        {
            var pair = (from debtor in debtors.Keys
                        from creditor in creditors.Keys
                        let key = (debtor, creditor)
                        orderby remaining.GetValueOrDefault(key) > 0 descending,
                            original.GetValueOrDefault(key) descending, debtor, creditor
                        select key).First();
            var amount = Math.Min(debtors[pair.debtor], creditors[pair.creditor]);
            transfers.Add(new(pair.debtor, pair.creditor, amount));
            remaining[pair] = Math.Max(0m, remaining.GetValueOrDefault(pair) - amount);
            Reduce(debtors, pair.debtor, amount);
            Reduce(creditors, pair.creditor, amount);
        }
    }

    private static void Reduce(Dictionary<Guid, decimal> amounts, Guid id, decimal amount)
    {
        if (amounts[id] == amount) amounts.Remove(id);
        else amounts[id] -= amount;
    }

    private static Transfer[] InTransferOrder(IEnumerable<Transfer> transfers) =>
        transfers.OrderBy(t => t.FromId).ThenBy(t => t.ToId).ThenBy(t => t.Amount).ToArray();

    private static bool Prefer(Transfer[] candidate, Transfer[] best, Dictionary<(Guid, Guid), decimal> original)
    {
        var comparison = RetainedCompared(candidate, best, original);
        if (comparison != 0) return comparison > 0;
        var candidateReassigned = candidate.Count(t => !original.ContainsKey((t.FromId, t.ToId)));
        var bestReassigned = best.Count(t => !original.ContainsKey((t.FromId, t.ToId)));
        if (candidateReassigned != bestReassigned) return candidateReassigned < bestReassigned;

        foreach (var (left, right) in candidate.Zip(best))
        {
            comparison = (left.FromId, left.ToId, left.Amount).CompareTo((right.FromId, right.ToId, right.Amount));
            if (comparison != 0) return comparison < 0;
        }
        return false;
    }

    private static int RetainedCompared(Transfer[] left, Transfer[] right, Dictionary<(Guid, Guid), decimal> original)
    {
        decimal Overlap(Transfer transfer) =>
            Math.Min(transfer.Amount, original.GetValueOrDefault((transfer.FromId, transfer.ToId)));
        // Compare the totals by cancelling equal amounts across both lists, which
        // also works when the sum of either plan exceeds the decimal range.
        var candidate = left.Select(Overlap).Where(amount => amount > 0).ToArray();
        var best = right.Select(Overlap).Where(amount => amount > 0).ToArray();
        var i = 0;
        var j = 0;
        while (i < candidate.Length && j < best.Length)
        {
            var matched = Math.Min(candidate[i], best[j]);
            candidate[i] -= matched;
            best[j] -= matched;
            if (candidate[i] == 0) i++;
            if (best[j] == 0) j++;
        }
        return (candidate.Length - i).CompareTo(best.Length - j);
    }
}
