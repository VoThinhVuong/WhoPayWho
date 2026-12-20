namespace WhoPayWho.Core;

public class DirectSettler : ISettler
{
    // Greedy matching per event, summed by pair, then opposite directions netted.
    public IReadOnlyList<Transfer> Settle(Group group)
    {
        var owed = new Dictionary<(int From, int To), decimal>();
        foreach (var e in group.Events)
            foreach (var t in GreedySettler.Match(BalanceCalculator.EventNets(e)))
                owed[(t.FromId, t.ToId)] = owed.GetValueOrDefault((t.FromId, t.ToId)) + t.Amount;

        return [.. owed
            .Select(o => new Transfer(o.Key.From, o.Key.To, o.Value - owed.GetValueOrDefault((o.Key.To, o.Key.From))))
            .Where(t => t.Amount > 0)
            .OrderBy(t => t.FromId).ThenBy(t => t.ToId)];
    }
}
