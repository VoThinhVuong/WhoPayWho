using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class CurrencyTests
{
    [Theory]
    [InlineData(Currency.VND)]
    [InlineData(Currency.USD)]
    public void Rounding_and_refunds_keep_the_smallest_unit(Currency currency)
    {
        foreach (var sign in new[] { 1, -1 })
        {
            var e = Ev(sign * 100, [new(A, sign * 60), new(B, sign * 40)], Equal(C, B, A));
            var shares = ShareCalculator.Shares(e, currency);
            Assert.Equal(sign * (currency == Currency.VND ? 34m : 33.34m), shares[A]);
            Assert.Equal(sign * (currency == Currency.VND ? 33m : 33.33m), shares[B]);
            Assert.Equal(shares[B], shares[C]);
            AssertConsistent(e, currency);
        }
    }

    [Fact]
    public void Fractional_percentages_are_independent_of_currency()
    {
        var e = Ev(100, [new(A, 100)], [new(A, 33.33m), new(B, 33.33m), new(C, 33.34m)], SplitMethod.Percentage);
        Assert.Equal(34m, ShareCalculator.Shares(e, Currency.VND)[C]);
        Assert.Equal(33.34m, ShareCalculator.Shares(e, Currency.USD)[C]);
        foreach (var currency in Enum.GetValues<Currency>())
        {
            AssertConsistent(e, currency);
            var invalid = e with { Participants = [new(A, 33.333m), new(B, 66.667m)] };
            Assert.NotEmpty(EventValidator.Validate(Members, invalid, currency));
        }
    }

    [Theory]
    [InlineData(Currency.VND)]
    [InlineData(Currency.USD)]
    public void Covering_moves_the_rounded_share(Currency currency)
    {
        var e = Ev(100, [new(A, 100)], [new(A, 1), new(B, 1, A), new(C, 1)], SplitMethod.Proportional);
        var shares = ShareCalculator.Shares(e, currency);
        Assert.Equal(currency == Currency.VND ? 67m : 66.67m, shares[A]);
        Assert.Equal(0m, shares[B]);
        AssertConsistent(e, currency);
        AssertConsistent(Ev(-100, [new(B, -100)], [new(A, -70), new(C, -30)], SplitMethod.Exact), currency);
        var itemized = Itemized(101, 90, [new(A, 10), new(B, 20)], A, B, C);
        Assert.Equal(currency == Currency.VND ? 45m : 44.89m, ShareCalculator.Shares(itemized, currency)[B]);
        AssertConsistent(itemized, currency);
    }

    [Fact]
    public void Vnd_rejects_fractional_money_even_when_the_total_is_whole()
    {
        Event[] events =
        [
            Ev(1.5m, [new(A, 1.5m)], Equal(A)),
            Ev(2, [new(A, 1.5m), new(B, .5m)], Equal(A, B)),
            Ev(2, [new(A, 2)], [new(A, 1.5m), new(B, .5m)], SplitMethod.Exact),
            Ev(2, [new(A, 2)], [new(A, 1.5m)], SplitMethod.Proportional),
            Itemized(2, 1.5m, [], A),
            Itemized(2, 2, [new(A, 1.5m)], B)
        ];
        foreach (var e in events)
        {
            Assert.Empty(EventValidator.Validate(Members, e, Currency.USD));
            Assert.NotEmpty(EventValidator.Validate(Members, e, Currency.VND));
        }
    }

    [Fact]
    public void Large_item_weights_can_exceed_the_range_of_a_long()
    {
        var members = Enumerable.Range(1, 12).Select(id => new Member(Key(id), $"Person {id}")).ToArray();
        var e = Itemized(9_000_000_000_000_000m, 9_000_000_000_000_000m,
            [new(A, 8_999_999_999_999_988m)], members.Select(m => m.Id).ToArray());
        Assert.Empty(EventValidator.Validate(members, e));
        var shares = ShareCalculator.Shares(e);
        Assert.Equal(1m, shares[B]);
        Assert.Equal(e.Total, shares.Values.Sum());
    }

    private static void AssertConsistent(Event e, Currency currency)
    {
        Assert.Empty(EventValidator.Validate(Members, e, currency));
        var shares = ShareCalculator.Shares(e, currency);
        Assert.Equal(e.Total, shares.Values.Sum());
        foreach (var mode in Enum.GetValues<SettlementMode>())
        {
            var group = GroupOf(e) with { Currency = currency, Mode = mode };
            var balances = BalanceCalculator.Balances(group);
            Assert.Equal(0m, balances.Values.Sum());
            AssertClearsBalances(group, Explainer.SettlerFor(mode).Settle(group));
            foreach (var member in Members)
            {
                var paid = e.Payments.Where(p => p.MemberId == member.Id).Sum(p => p.Amount);
                Assert.Equal(paid - shares.GetValueOrDefault(member.Id), balances[member.Id]);
                Assert.Equal(balances[member.Id], Explainer.Explain(group, member.Id).Balance);
            }
        }
    }
}
