using System.Collections.ObjectModel;

namespace WhoPayWho.Core;

public record EventLine(Guid EventId, string Title, DateOnly Date, decimal Paid, decimal Share, decimal Net, IReadOnlyList<Item> Items);

public record ExplainedTransfer(Transfer Transfer, string? Note)
{
    public Guid? TransferId { get; init; }
}

public record Explanation(
    Member Member,
    IReadOnlyList<EventLine> Events,
    decimal Balance,
    IReadOnlyList<ExplainedTransfer> Transfers,
    IReadOnlyList<Repayment> Repayments);

public static class Explainer
{
    public const int AlgorithmVersion = 1;

    public const string PayerNote =
        "You may be paying someone who didn't pay for you. This reduces the number of transfers. Your total stays the same.";

    public const string RecipientNote =
        "You may receive money from someone you didn't pay for. This reduces the number of transfers. Your total stays the same.";

    public static ISettler SettlerFor(SettlementMode mode) =>
        mode == SettlementMode.Direct ? new DirectSettler() : new OptimalSettler();

    public static SettlementCalculation Calculate(Group group, CancellationToken cancellationToken = default)
    {
        GroupCapacity.Validate(group.Members.Count);
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            return CalculateGroup(group, cancellationToken);
        }
        catch (Exception ex) when (ex is OverflowException or InvalidOperationException or KeyNotFoundException)
        {
            throw new SettlementCalculationException("The settlement could not be calculated.", ex);
        }
    }

    private static SettlementCalculation CalculateGroup(Group group, CancellationToken cancellationToken)
    {
        var lines = group.Members.ToDictionary(m => m.Id, _ => new List<EventLine>());
        var eventAmounts = new List<(Event Event, IReadOnlyDictionary<Guid, decimal> Nets)>(group.Events.Count);
        foreach (var e in group.Events)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var shares = ShareCalculator.Shares(e, group.Currency);
            var nets = BalanceCalculator.EventNets(e, shares);
            eventAmounts.Add((e, nets));
            foreach (var (memberId, net) in nets)
            {
                var share = shares.GetValueOrDefault(memberId);
                var paid = e.Payments.Where(p => p.MemberId == memberId).Sum(p => p.Amount);
                if (paid == 0 && !shares.ContainsKey(memberId)) continue;
                var items = e.Itemization?.Items.Where(i => i.MemberId == memberId).ToArray() ?? [];
                lines[memberId].Add(new(e.Id, e.Title, e.Date, paid, share, net, Array.AsReadOnly(items)));
            }
        }
        var balances = new ReadOnlyDictionary<Guid, decimal>(
            BalanceCalculator.Balances(group, eventAmounts.Select(e => e.Nets)).ToDictionary());
        var direct = DirectSettler.Attribute(group, eventAmounts, cancellationToken);
        var transfers = group.Mode == SettlementMode.Direct ? direct.Transfers
            : OptimalSettler.Match(balances, direct.Transfers, group.Currency, cancellationToken);
        var evidence = EvidenceBuilder.Build(balances, direct, transfers, cancellationToken);
        var timelines = lines.ToDictionary(line => line.Key, line => (IReadOnlyList<EventLine>)line.Value.AsReadOnly());
        return new(balances, transfers, direct, evidence, group.Members.ToDictionary(m => m.Id), timelines,
            Array.AsReadOnly(group.Repayments.ToArray()));
    }

    public static Explanation Explain(Group group, Guid memberId) => Explain(Calculate(group), memberId);

    public static Explanation Explain(SettlementCalculation calculation, Guid memberId)
    {
        var explained = calculation.Transfers.Select((transfer, index) => (transfer, id: CalculationId.Transfer(index + 1)))
            .Where(t => t.transfer.FromId == memberId || t.transfer.ToId == memberId)
            .Select(t => new ExplainedTransfer(t.transfer,
                calculation.DirectPairs.Contains((t.transfer.FromId, t.transfer.ToId)) ? null
                : t.transfer.FromId == memberId ? PayerNote
                : RecipientNote) { TransferId = t.id }).ToArray();
        var repayments = calculation.Repayments.Where(p => p.FromId == memberId || p.ToId == memberId).ToArray();
        return new(calculation.Members[memberId], calculation.Timeline[memberId], calculation.Balances[memberId],
            Array.AsReadOnly(explained), Array.AsReadOnly(repayments));
    }
}
