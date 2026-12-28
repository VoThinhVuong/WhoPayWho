using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class ShareCalculatorTests
{
    [Theory]
    [InlineData(1)]
    [InlineData(-1)]
    public void Fractional_rates_reconcile_payers_and_exact_shares(int sign)
    {
        var rate = new ExchangeRate("USD", "Dollar", "$", 2, 1, 25500.5m);
        var source = Ev(3 * sign, [new(C, sign), new(A, sign), new(B, sign)],
            [new(B, sign), new(C, sign), new(A, sign)], SplitMethod.Exact);
        var bill = CurrencyConversion.ToVnd(source, rate);
        Assert.Empty(EventValidator.Validate(Members, bill, Currency.VND));
        Assert.Equal(76502 * sign, bill.Total);
        Assert.Equal(25500 * sign, bill.Payments[0].Amount);
        Assert.Equal(bill.Total, bill.Participants.Sum(p => p.Value));
        Assert.Equal(source.Total, bill.Conversion!.Total);
    }

    private static void AssertShares(Event e, params (Guid Id, decimal Share)[] expected)
    {
        var shares = ShareCalculator.Shares(e);
        foreach (var (id, share) in expected) Assert.Equal(share, shares[id]);
        Assert.Equal(e.Total, shares.Values.Sum());
    }

    [Fact]
    public void Rounding_gives_leftover_cent_to_lowest_id_on_tie() =>
        AssertShares(Ev(100, [new(A, 100)], Equal(A, B, C)), (A, 33.34m), (B, 33.33m), (C, 33.33m));

    [Fact]
    public void Fractional_percent_gives_leftover_cent_to_largest_remainder() =>
        AssertShares(
            Ev(10, [new(A, 10)], [new(A, 33.33m), new(B, 33.33m), new(C, 33.34m)], SplitMethod.Percentage),
            (A, 3.33m), (B, 3.33m), (C, 3.34m));

    [Fact]
    public void Original_total_checks_proportions_and_keeps_final_shares()
    {
        var bill = Ev(80, [new(A, 80)], [new(A, 40), new(B, 60)], SplitMethod.Proportional)
            with { OriginalTotal = 100 };
        Assert.Empty(EventValidator.Validate(Members, bill));
        AssertShares(bill, (A, 32), (B, 48));
        Assert.Contains(EventValidator.ValidateInputs(Members, bill with { OriginalTotal = 99 }, Currency.USD),
            issue => issue.Code == "subtotal_sum");
        var exact = bill with { Split = SplitMethod.Exact, Participants = [new(A, 30), new(B, 50)] };
        Assert.Empty(EventValidator.Validate(Members, exact));
        AssertShares(exact, (A, 30), (B, 50));
    }

    [Fact]
    public void Charges_split_by_subtotal() =>
        AssertShares(
            Ev(107.91m, [new(A, 107.91m)], [new(A, 35), new(B, 35), new(C, 20)], SplitMethod.Proportional),
            (A, 41.97m), (B, 41.96m), (C, 23.98m));

    [Fact]
    public void Treat_moves_covered_share_to_coverer() =>
        AssertShares(
            Ev(107.91m, [new(A, 107.91m)], [new(A, 35), new(B, 35, CoveredBy: A), new(C, 20)], SplitMethod.Proportional),
            (A, 83.93m), (B, 0m), (C, 23.98m));

    [Fact]
    public void Exact_uses_entered_amounts() =>
        AssertShares(Ev(50, [new(A, 50)], [new(A, 12.5m), new(B, 37.5m)], SplitMethod.Exact), (A, 12.5m), (B, 37.5m));

    [Fact]
    public void Refund_rounds_on_absolute_value_and_restores_sign() =>
        AssertShares(Ev(-100, [new(A, -100)], Equal(A, B, C)), (A, -33.34m), (B, -33.33m), (C, -33.33m));

    [Fact]
    public void Zero_weight_gets_no_leftover_cent() =>
        AssertShares(
            Ev(0.10m, [new(A, 0.10m)], [new(A, 1), new(B, 1), new(C, 1), new(D, 0)], SplitMethod.Proportional),
            (A, 0.04m), (B, 0.03m), (C, 0.03m), (D, 0m));

    [Fact]
    public void Personal_items_plus_equal_part_of_the_rest() =>
        AssertShares(Itemized(90, 90, [new(A, 10, "drink"), new(B, 20, "drink")], A, B, C), (A, 30), (B, 40), (C, 20));

    [Fact]
    public void Personal_items_carry_their_own_service_charge() =>
        AssertShares(Itemized(99, 90, [new(A, 10), new(B, 20)], A, B, C), (A, 33), (B, 44), (C, 22));

    [Fact]
    public void Item_owner_who_does_not_share_pays_only_their_items() =>
        AssertShares(Itemized(35, 35, [new(D, 5)], A, B, C), (A, 10), (B, 10), (C, 10), (D, 5));

    [Fact]
    public void Items_can_cover_the_whole_bill() =>
        AssertShares(Itemized(33, 30, [new(A, 10), new(B, 20)]), (A, 11), (B, 22));

    [Fact]
    public void Itemized_rounding_uses_largest_remainder() =>
        AssertShares(Itemized(10.01m, 10.01m, [], A, B, C), (A, 3.34m), (B, 3.34m), (C, 3.33m));

    [Fact]
    public void Large_totals_do_not_overflow() =>
        AssertShares(
            Ev(99_999_999_999.99m, [new(A, 99_999_999_999.99m)], [new(A, 99_999_999_999.99m), new(B, 1)], SplitMethod.Proportional),
            (A, 99_999_999_998.99m), (B, 1m));
}
