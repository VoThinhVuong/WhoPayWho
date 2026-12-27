using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class ExplainerTests
{
    [Fact]
    public void Direct_two_events()
    {
        var group = TwoEvents();
        var transfers = new DirectSettler().Settle(group);
        Assert.Equal([new(B, A, 20), new(C, A, 20), new(C, D, 10), new(E, D, 10)], transfers);
        AssertClearsBalances(group, transfers);
    }

    [Fact]
    public void Direct_nets_opposite_directions()
    {
        var group = GroupOf(
            Ev(40, [new(A, 40)], Equal(A, B), id: 1),
            Ev(10, [new(B, 10)], Equal(A, B), id: 2));
        Assert.Equal([new(B, A, 15)], new DirectSettler().Settle(group));
    }

    [Fact]
    public void Explain_payer_gets_note_when_paying_someone_who_did_not_pay_for_them()
    {
        var x = Explainer.Explain(TwoEvents(), B);
        var t = Assert.Single(x.Transfers);
        Assert.Equal(new Transfer(B, D, 20), t.Transfer);
        Assert.Equal(Explainer.PayerNote, t.Note);
    }

    [Fact]
    public void Explain_recipient_gets_note_only_for_unmatched_transfer()
    {
        var x = Explainer.Explain(TwoEvents(), A);
        Assert.Collection(x.Transfers,
            t => { Assert.Equal(new Transfer(C, A, 30), t.Transfer); Assert.Null(t.Note); },
            t => { Assert.Equal(new Transfer(E, A, 10), t.Transfer); Assert.Equal(Explainer.RecipientNote, t.Note); });
    }

    [Fact]
    public void Explain_lists_member_events_with_paid_share_and_net()
    {
        var x = Explainer.Explain(TwoEvents(), C);
        Assert.Equal([(Key(1), 0m, 20m, -20m), (Key(2), 0m, 10m, -10m)], x.Events.Select(l => (l.EventId, l.Paid, l.Share, l.Net)));
        Assert.Equal(-30m, x.Balance);
        Assert.Equal(BalanceCalculator.Balances(TwoEvents())[C], x.Balance);
    }

    [Fact]
    public void Explain_lists_member_items_for_itemized_event()
    {
        var group = GroupOf(Itemized(99, 90, [new(B, 20, "beer"), new(B, 5, "fries"), new(C, 10, "tea")], A, B, C));
        var line = Assert.Single(Explainer.Explain(group, B).Events);
        Assert.Equal([("beer", 20m), ("fries", 5m)], line.Items.Select(i => (i.Label, i.Amount)));
        Assert.Empty(Assert.Single(Explainer.Explain(group, A).Events).Items);
    }

    [Fact]
    public void Explain_in_direct_mode_has_no_notes()
    {
        var x = Explainer.Explain(TwoEvents() with { Mode = SettlementMode.Direct }, A);
        Assert.All(x.Transfers, t => Assert.Null(t.Note));
        Assert.Equal([new(B, A, 20), new(C, A, 20)], x.Transfers.Select(t => t.Transfer));
    }
}
