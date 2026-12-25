namespace WhoPayWho.Core;

public static class BalanceCalculator
{
    // Paid minus share for one event. Positive means the member is owed.
    public static IReadOnlyDictionary<int, decimal> EventNets(Event e, Currency currency = Currency.USD)
    {
        var nets = new Dictionary<int, decimal>();
        foreach (var p in e.Payments) nets[p.MemberId] = nets.GetValueOrDefault(p.MemberId) + p.Amount;
        foreach (var (id, share) in ShareCalculator.Shares(e, currency)) nets[id] = nets.GetValueOrDefault(id) - share;
        return nets;
    }

    // Balance for every group member, including those with zero.
    public static IReadOnlyDictionary<int, decimal> Balances(Group group)
    {
        var balances = group.Members.ToDictionary(m => m.Id, _ => 0m);
        foreach (var e in group.Events)
            foreach (var (id, net) in EventNets(e, group.Currency))
                balances[id] = balances.GetValueOrDefault(id) + net;
        foreach (var payment in group.Repayments)
        {
            balances[payment.FromId] += payment.Amount;
            balances[payment.ToId] -= payment.Amount;
        }
        return balances;
    }
}
