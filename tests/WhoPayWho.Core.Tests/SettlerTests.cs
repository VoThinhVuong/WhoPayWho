using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class SettlerTests
{
    public static void AssertClearsBalances(Group group, IReadOnlyList<Transfer> transfers)
    {
        var balances = BalanceCalculator.Balances(group).ToDictionary();
        foreach (var t in transfers)
        {
            Assert.True(t.Amount > 0);
            balances[t.FromId] += t.Amount;
            balances[t.ToId] -= t.Amount;
        }
        Assert.All(balances.Values, b => Assert.Equal(0m, b));
    }

    [Fact]
    public void Greedy_two_events()
    {
        var group = TwoEvents();
        var transfers = new GreedySettler().Settle(group);
        Assert.Equal([new(C, A, 30), new(B, D, 20), new(E, A, 10)], transfers);
        AssertClearsBalances(group, transfers);
    }

    [Fact]
    public void Greedy_uses_at_most_n_minus_one_transfers()
    {
        var group = GroupOf(
            Ev(100, [new(A, 100)], Equal(A, B, C, D, E), id: 1),
            Ev(33.33m, [new(B, 33.33m)], [new(C, 1), new(D, 2), new(E, 3)], SplitMethod.Proportional, id: 2));
        var transfers = new GreedySettler().Settle(group);
        var nonZero = BalanceCalculator.Balances(group).Values.Count(b => b != 0);
        Assert.True(transfers.Count <= nonZero - 1);
        AssertClearsBalances(group, transfers);
    }

    [Fact]
    public void Greedy_settled_group_needs_no_transfers() =>
        Assert.Empty(new GreedySettler().Settle(GroupOf(Ev(30, [new(A, 30)], Equal(A)))));
}
