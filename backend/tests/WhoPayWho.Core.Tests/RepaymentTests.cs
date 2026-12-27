using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class RepaymentTests
{
    [Theory]
    [InlineData(5)]
    [InlineData(20)]
    [InlineData(25)]
    public void Repayments_preserve_zero_sum_and_clear_in_both_modes(int amount)
    {
        var group = GroupOf(Ev(40, [new(A, 40)], Equal(A, B))) with
        {
            Repayments = [new(Key(1), B, A, amount, new DateOnly(2026, 12, 23))]
        };
        var balances = BalanceCalculator.Balances(group);
        Assert.Equal(0m, balances.Values.Sum());
        Assert.Equal(20m - amount, balances[A]);
        foreach (var mode in Enum.GetValues<SettlementMode>())
        {
            var explanation = Explainer.Explain(group with { Mode = mode }, B);
            Assert.Equal(amount - 20m, explanation.Balance);
            Assert.Single(explanation.Repayments);
            AssertClearsBalances(group, Explainer.SettlerFor(mode).Settle(group));
        }
    }
}
