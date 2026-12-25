namespace WhoPayWho.Core;

public record EventLine(int EventId, string Title, DateOnly Date, decimal Paid, decimal Share, decimal Net, IReadOnlyList<Item> Items);

public record ExplainedTransfer(Transfer Transfer, string? Note);

public record Explanation(
    Member Member,
    IReadOnlyList<EventLine> Events,
    decimal Balance,
    IReadOnlyList<ExplainedTransfer> Transfers,
    IReadOnlyList<Repayment> Repayments);

public static class Explainer
{
    public const string PayerNote =
        "You may be paying someone who didn't pay for you. This reduces the number of transfers. Your total stays the same.";

    public const string RecipientNote =
        "You may receive money from someone you didn't pay for. This reduces the number of transfers. Your total stays the same.";

    public static ISettler SettlerFor(SettlementMode mode) =>
        mode == SettlementMode.Direct ? new DirectSettler() : new GreedySettler();

    public static Explanation Explain(Group group, int memberId)
    {
        var member = group.Members.Single(m => m.Id == memberId);

        var lines = new List<EventLine>();
        foreach (var e in group.Events)
        {
            var paid = e.Payments.Where(p => p.MemberId == memberId).Sum(p => p.Amount);
            if (!ShareCalculator.Shares(e, group.Currency).TryGetValue(memberId, out var share) && paid == 0) continue;
            var items = e.Itemization?.Items.Where(i => i.MemberId == memberId).ToList() ?? [];
            lines.Add(new EventLine(e.Id, e.Title, e.Date, paid, share, paid - share, items));
        }

        var transfers = SettlerFor(group.Mode).Settle(group)
            .Where(t => t.FromId == memberId || t.ToId == memberId)
            .ToList();
        var direct = group.Mode == SettlementMode.Simplified
            ? new DirectSettler().Settle(group).Select(t => (t.FromId, t.ToId)).ToHashSet()
            : null;

        var explained = transfers.Select(t => new ExplainedTransfer(t,
            direct is null || direct.Contains((t.FromId, t.ToId)) ? null
            : t.FromId == memberId ? PayerNote
            : RecipientNote)).ToList();

        var repayments = group.Repayments.Where(p => p.FromId == memberId || p.ToId == memberId).ToList();
        var balance = lines.Sum(l => l.Net) + repayments.Sum(p => p.FromId == memberId ? p.Amount : -p.Amount);
        return new Explanation(member, lines, balance, explained, repayments);
    }
}
