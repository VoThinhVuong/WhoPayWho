namespace WhoPayWho.Core;

public interface ISettler
{
    IReadOnlyList<Transfer> Settle(Group group);
}

public class GreedySettler : ISettler
{
    public IReadOnlyList<Transfer> Settle(Group group)
    {
        GroupCapacity.Validate(group.Members.Count);
        return Match(BalanceCalculator.Balances(group));
    }

    // Largest debtor pays largest creditor, ties by lowest ID, until every balance is zero.
    public static IReadOnlyList<Transfer> Match(IReadOnlyDictionary<Guid, decimal> balances)
    {
        var open = balances.Where(b => b.Value != 0).ToDictionary(b => b.Key, b => b.Value);
        var transfers = new List<Transfer>();
        while (open.Count > 0)
        {
            var debtor = open.Where(b => b.Value < 0).OrderBy(b => b.Value).ThenBy(b => b.Key).First().Key;
            var creditor = open.Where(b => b.Value > 0).OrderByDescending(b => b.Value).ThenBy(b => b.Key).First().Key;
            var amount = Math.Min(-open[debtor], open[creditor]);
            transfers.Add(new Transfer(debtor, creditor, amount));
            open[debtor] += amount;
            open[creditor] -= amount;
            if (open[debtor] == 0) open.Remove(debtor);
            if (open[creditor] == 0) open.Remove(creditor);
        }
        return transfers;
    }
}
