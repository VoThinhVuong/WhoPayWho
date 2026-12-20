using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class ShareCalculatorTests
{
    private static void AssertShares(Event e, params (int Id, decimal Share)[] expected)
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
    public void Large_totals_do_not_overflow() =>
        AssertShares(
            Ev(99_999_999_999.99m, [new(A, 99_999_999_999.99m)], [new(A, 99_999_999_999.99m), new(B, 1)], SplitMethod.Proportional),
            (A, 99_999_999_998.99m), (B, 1m));
}
