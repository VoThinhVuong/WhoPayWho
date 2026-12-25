namespace WhoPayWho.Core;

public class DirectSettler : ISettler
{
    // Greedy matching per event, summed by pair, then opposite directions netted.
    public IReadOnlyList<Transfer> Settle(Group group)
    {
        var owed = new Dictionary<(int From, int To), decimal>();
        foreach (var e in group.Events)
            foreach (var t in GreedySettler.Match(BalanceCalculator.EventNets(e, group.Currency)))
                owed[(t.FromId, t.ToId)] = owed.GetValueOrDefault((t.FromId, t.ToId)) + t.Amount;

        // A payment offsets the debt for this pair; any excess reverses it.
        foreach (var payment in group.Repayments)
        {
            var reverse = (payment.ToId, payment.FromId);
            owed[reverse] = owed.GetValueOrDefault(reverse) + payment.Amount;
        }

        return [.. owed
            .Select(o => new Transfer(o.Key.From, o.Key.To, o.Value - owed.GetValueOrDefault((o.Key.To, o.Key.From))))
            .Where(t => t.Amount > 0)
            .OrderBy(t => t.FromId).ThenBy(t => t.ToId)];
    }
}
