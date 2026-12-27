namespace WhoPayWho.Core;

public static class BalanceCalculator
{
    // Paid minus share for one event. Positive means the member is owed.
    public static IReadOnlyDictionary<Guid, decimal> EventNets(Event e, Currency currency = Currency.USD)
        => EventNets(e, ShareCalculator.Shares(e, currency));

    internal static IReadOnlyDictionary<Guid, decimal> EventNets(Event e, IReadOnlyDictionary<Guid, decimal> shares)
    {
        var nets = new Dictionary<Guid, decimal>();
        foreach (var p in e.Payments) nets[p.MemberId] = nets.GetValueOrDefault(p.MemberId) + p.Amount;
        foreach (var (id, share) in shares) nets[id] = nets.GetValueOrDefault(id) - share;
        return nets;
    }

    // Balance for every group member, including those with zero.
    public static IReadOnlyDictionary<Guid, decimal> Balances(Group group)
        => Balances(group, group.Events.Select(e => EventNets(e, group.Currency)));

    internal static IReadOnlyDictionary<Guid, decimal> Balances(Group group,
        IEnumerable<IReadOnlyDictionary<Guid, decimal>> eventNets)
    {
        var balances = group.Members.ToDictionary(m => m.Id, _ => 0m);
        foreach (var nets in eventNets)
            foreach (var (id, net) in nets)
                balances[id] = balances.GetValueOrDefault(id) + net;
        foreach (var payment in group.Repayments)
        {
            balances[payment.FromId] += payment.Amount;
            balances[payment.ToId] -= payment.Amount;
        }
        return balances;
    }
}
