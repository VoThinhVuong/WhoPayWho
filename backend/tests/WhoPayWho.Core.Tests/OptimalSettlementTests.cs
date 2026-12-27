using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class OptimalSettlementTests
{
    public static readonly Guid F = Key(6);

    [Fact]
    public void Group_capacity_counts_all_members_even_when_their_balances_are_zero()
    {
        var book = Book.Empty.CreateGroup("Trip");
        for (var i = 1; i <= GroupCapacity.MaximumMembers; i++)
            book = book.AddMember("Trip", $" Member {i} ");
        var full = book.FindGroup("Trip");
        Assert.Equal("Member 20", full.Members[^1].Name);
        Assert.Empty(Explainer.Calculate(full).Transfers);
        Assert.Throws<DomainException>(() => book.AddMember("Trip", "Member 21"));
        var oversized = full with { Members = [.. full.Members, new(Key(21), "Member 21")] };
        foreach (var mode in Enum.GetValues<SettlementMode>())
            Assert.Throws<DomainException>(() => Explainer.Calculate(oversized with { Mode = mode }));
    }

    [Fact]
    public void Finds_the_exact_pair_largest_first_misses()
    {
        var group = FromBalances([8, 7, 5, -12, -8]);
        var calculation = Explainer.Calculate(group);
        Assert.Equal(4, new GreedySettler().Settle(group).Count);
        Assert.Equal([new(D, B, 7), new(D, C, 5), new(E, A, 8)], calculation.Transfers);
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Chain_evidence_includes_both_events_and_the_intermediary()
    {
        var group = ForDebts((B, A, 50), (A, C, 50));
        var calculation = Explainer.Calculate(group);
        Assert.Equal(new(B, C, 50), Assert.Single(calculation.Transfers));
        var cycle = Assert.Single(calculation.EvidenceFor(A));
        Assert.Equal(EvidenceKind.Chain, cycle.Kind);
        Assert.Equal(new[] { new EvidenceLeg(B, A, CalculationId.Obligation(1), null), new(A, C, CalculationId.Obligation(2), null), new(C, B, null, CalculationId.Transfer(1)) }, cycle.Legs);
        Assert.Equal([Key(1), Key(2)], calculation.Obligations.Select(o => o.EventId));
        Assert.Equal(CalculationId.Transfer(1), Assert.Single(Explainer.Explain(calculation, B).Transfers).TransferId);
        Assert.Empty(calculation.EvidenceFor(D));
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Exchange_preserves_familiar_recipients_and_both_payments_reference_one_cycle()
    {
        var group = ForDebts((A, C, 6), (A, D, 4), (B, C, 4), (B, D, 6));
        var calculation = Explainer.Calculate(group);
        Assert.Equal([new(A, C, 10), new(B, D, 10)], calculation.Transfers);
        var exchange = Assert.Single(calculation.Evidence, cycle => cycle.Kind == EvidenceKind.Reassignment);
        Assert.Equal(4, exchange.Amount);
        Assert.Equal(4, exchange.Legs.Count);
        Assert.Contains(exchange, calculation.EvidenceFor(A));
        Assert.Contains(exchange, calculation.EvidenceFor(B));
        Assert.Equal([CalculationId.Transfer(1), CalculationId.Transfer(2)], exchange.Legs.Where(leg => leg.TransferId.HasValue).Select(leg => leg.TransferId).Order());
        Assert.Equal([6m, 6m], calculation.Evidence.Where(c => c.Kind == EvidenceKind.Direct).Select(c => c.Amount));
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Exchange_can_mix_originally_disconnected_debts()
    {
        var group = ForDebts((A, C, 6), (A, D, 4), (B, E, 6), (F, E, 4));
        var calculation = Explainer.Calculate(group);
        Assert.Equal([new(A, E, 10), new(B, C, 6), new(F, D, 4)], calculation.Transfers);
        Assert.Equal([4m, 6m], calculation.EvidenceFor(A).Select(c => c.Amount).Order());
        Assert.All(calculation.Evidence, cycle => Assert.Equal(EvidenceKind.Reassignment, cycle.Kind));
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Circular_debts_cancel_in_simplified_and_remain_in_direct()
    {
        var group = ForDebts((A, B, 5), (B, C, 5), (C, A, 5));
        var calculation = Explainer.Calculate(group);
        Assert.Empty(calculation.Transfers);
        var cancellation = Assert.Single(calculation.Evidence);
        Assert.Equal(EvidenceKind.Cancellation, cancellation.Kind);
        Assert.Equal(5, cancellation.Amount);
        Assert.Equal(3, cancellation.Legs.Count);
        VerifyEvidence(group, calculation);

        var direct = Explainer.Calculate(group with { Mode = SettlementMode.Direct });
        Assert.Equal([new(A, B, 5), new(B, C, 5), new(C, A, 5)], direct.Transfers);
        Assert.All(direct.Evidence, cycle => Assert.Equal(EvidenceKind.Direct, cycle.Kind));
        VerifyEvidence(group, direct);
    }

    [Fact]
    public void Tied_plans_keep_existing_pairs()
    {
        var group = ForDebts((A, D, 5), (B, C, 5));
        Assert.Equal([new(A, D, 5), new(B, C, 5)], Explainer.Calculate(group).Transfers);
    }

    [Fact]
    public void Offsets_consume_oldest_events_first_and_track_repayment_separately()
    {
        var group = ForDebts((A, B, 3), (A, B, 5), (B, A, 2)) with
        {
            Repayments = [new(Key(1), A, B, 3, new DateOnly(2026, 12, 19))]
        };
        var calculation = Explainer.Calculate(group);
        Assert.Equal(new(A, B, 3), Assert.Single(calculation.Transfers));
        Assert.Collection(calculation.Evidence,
            c => { Assert.Equal(2, c.Amount); Assert.Equal([CalculationId.Obligation(1), CalculationId.Obligation(3)], c.Legs.Select(l => l.ObligationId)); },
            c => { Assert.Equal(1, c.Amount); Assert.Equal([CalculationId.Obligation(1), CalculationId.Obligation(4)], c.Legs.Select(l => l.ObligationId)); },
            c => { Assert.Equal(2, c.Amount); Assert.Equal([CalculationId.Obligation(2), CalculationId.Obligation(4)], c.Legs.Select(l => l.ObligationId)); },
            c => { Assert.Equal(3, c.Amount); Assert.Equal(EvidenceKind.Direct, c.Kind); });
        Assert.Equal(Key(1), calculation.Obligations[^1].RepaymentId);
        VerifyEvidence(group, calculation);
    }

    [Theory]
    [InlineData(Currency.USD, "0.01")]
    [InlineData(Currency.VND, "1000")]
    [InlineData(Currency.USD, "100000000000000000")]
    [InlineData(Currency.VND, "4000000000000000000000000000")]
    public void Twenty_nonzero_balances_and_wide_amounts(Currency currency, string unit)
    {
        var amount = decimal.Parse(unit, System.Globalization.CultureInfo.InvariantCulture);
        var group = ForDebts(Enumerable.Range(1, 10).Select(i => (Key(i), Key(i + 10), amount)).ToArray()) with
        {
            Currency = currency
        };
        var calculation = Explainer.Calculate(group);
        Assert.Equal(10, calculation.Transfers.Count);
        Assert.Equal(new DirectSettler().Settle(group), calculation.Transfers);
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Refunds_use_the_same_original_matching_with_reversed_net()
    {
        var refund = Ev(-0.03m, [new(A, -0.03m)], [new(B, -0.03m)], SplitMethod.Exact);
        var group = GroupOf(refund);
        var calculation = Explainer.Calculate(group);
        Assert.Equal(new(A, B, 0.03m), Assert.Single(calculation.Transfers));
        VerifyEvidence(group, calculation);
    }

    [Fact]
    public void Settlement_honors_request_cancellation()
    {
        var group = FromBalances([8, 7, 5, -12, -8]);
        Assert.Throws<OperationCanceledException>(() => Explainer.Calculate(group, new CancellationToken(true)));
    }

    [Fact]
    public void Invalid_nonzero_group_total_fails_calculation()
    {
        var group = GroupOf(Ev(15, [new(A, 15)], [new(B, 5)], SplitMethod.Exact));
        Assert.Throws<SettlementCalculationException>(() => Explainer.Calculate(group));
    }

    [Fact]
    public void Small_cases_match_exhaustive_partitions_and_are_stable_when_input_is_shuffled()
    {
        var random = new Random(65);
        for (var trial = 0; trial < 140; trial++)
        {
            var balances = Enumerable.Range(0, random.Next(2, 9)).Select(_ => random.Next(-8, 9)).ToList();
            balances.Add(-balances.Sum());
            var group = FromBalances(balances.ToArray());
            var calculation = Explainer.Calculate(group);
            var nonzero = balances.Where(v => v != 0).ToArray();
            Assert.Equal(nonzero.Length - MaximumBlocks(nonzero), calculation.Transfers.Count);
            Assert.True(calculation.Transfers.Count <= new DirectSettler().Settle(group).Count);
            Assert.All(calculation.Transfers, transfer => Assert.NotEqual(transfer.FromId, transfer.ToId));
            VerifyEvidence(group, calculation);
            var shuffled = Explainer.Calculate(group with
            {
                Members = group.Members.OrderBy(_ => random.Next()).ToArray(),
                Events = group.Events.OrderBy(_ => random.Next()).ToArray()
            });
            Assert.Equal(calculation.Transfers, shuffled.Transfers);
            Assert.Equal(calculation.Obligations, shuffled.Obligations);
            Assert.Equal(calculation.Evidence.Select(e => (e.Id, e.Kind, e.Amount)),
                shuffled.Evidence.Select(e => (e.Id, e.Kind, e.Amount)));
            foreach (var (expected, actual) in calculation.Evidence.Zip(shuffled.Evidence))
                Assert.Equal(expected.Legs, actual.Legs);
        }
    }

    private static Group FromBalances(int[] balances)
    {
        // Build the case through ordinary events. Derive the expected minimum independently below.
        var obligations = GreedySettler.Match(balances.Select((value, index) => (index, value))
            .ToDictionary(b => Key(b.index + 1), b => (decimal)b.value));
        return ForDebts(obligations.Select(t => (t.FromId, t.ToId, t.Amount)).ToArray()) with
        {
            Members = Enumerable.Range(1, balances.Length).Select(id => new Member(Key(id), id.ToString())).ToArray()
        };
    }

    private static Group ForDebts(params (Guid From, Guid To, decimal Amount)[] debts) =>
        new(Key(1), "Trip", Enumerable.Range(1, debts.Select(d => Math.Max(BitConverter.ToInt32(d.From.ToByteArray()), BitConverter.ToInt32(d.To.ToByteArray()))).DefaultIfEmpty().Max())
            .Select(id => new Member(Key(id), id.ToString())).ToArray(),
            debts.Select((debt, i) =>
                Ev(debt.Amount, [new(debt.To, debt.Amount)], [new(debt.From, debt.Amount)], SplitMethod.Exact, i + 1))
                .ToArray());

    private static int MaximumBlocks(int[] balances)
    {
        if (balances.Length == 0) return 0;
        var best = 0;
        for (var subset = 1; subset < 1 << balances.Length; subset += 2)
        {
            if (balances.Where((_, i) => (subset & (1 << i)) != 0).Sum() != 0) continue;
            var remaining = balances.Where((_, i) => (subset & (1 << i)) == 0).ToArray();
            best = Math.Max(best, 1 + MaximumBlocks(remaining));
        }
        return best;
    }

    private static void VerifyEvidence(Group group, SettlementCalculation calculation)
    {
        AssertClearsBalances(group, calculation.Transfers);
        var portions = calculation.Evidence.SelectMany(c => c.Legs.Select(leg => (leg, c.Amount))).ToArray();
        foreach (var obligation in calculation.Obligations)
            Assert.Equal(obligation.Amount, portions.Where(p => p.leg.ObligationId == obligation.Id).Sum(p => p.Amount));
        foreach (var (transfer, index) in calculation.Transfers.Index().Select(pair => (pair.Item, pair.Index)))
            Assert.Equal(transfer.Amount, portions.Where(p => p.leg.TransferId == CalculationId.Transfer(index + 1)).Sum(p => p.Amount));
    }
}
