using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class BalanceCalculatorTests
{
    private static void AssertBalances(Group group, params (Guid Id, decimal Balance)[] expected)
    {
        var balances = BalanceCalculator.Balances(group);
        foreach (var (id, balance) in expected) Assert.Equal(balance, balances[id]);
        Assert.Equal(0m, balances.Values.Sum());
    }

    [Fact]
    public void Equal_split() =>
        AssertBalances(GroupOf(Ev(90, [new(A, 90)], Equal(A, B, C))), (A, 60), (B, -30), (C, -30));

    [Fact]
    public void Two_payers() =>
        AssertBalances(GroupOf(Ev(120, [new(A, 80), new(B, 40)], Equal(A, B, C))), (A, 40), (B, 0), (C, -40));

    [Fact]
    public void Refund() =>
        AssertBalances(GroupOf(Ev(-30, [new(A, -30)], Equal(A, B, C))), (A, -20), (B, 10), (C, 10));

    [Fact]
    public void Uneven_rounding_across_events_sums_to_zero() =>
        AssertBalances(GroupOf(
            Ev(100, [new(A, 100)], Equal(A, B, C), id: 1),
            Ev(107.91m, [new(B, 50), new(C, 57.91m)], [new(A, 35), new(B, 35, CoveredBy: D), new(C, 20)], SplitMethod.Proportional, id: 2),
            Ev(-10, [new(E, -10)], Equal(A, B, C), id: 3)));
}
