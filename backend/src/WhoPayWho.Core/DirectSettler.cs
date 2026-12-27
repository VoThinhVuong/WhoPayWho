namespace WhoPayWho.Core;

public class DirectSettler : ISettler
{
    public IReadOnlyList<Transfer> Settle(Group group)
    {
        GroupCapacity.Validate(group.Members.Count);
        return Attribute(group,
            group.Events.Select(e => (e, BalanceCalculator.EventNets(e, group.Currency))),
            CancellationToken.None).Transfers;
    }

    internal static DirectObligations Attribute(Group group,
        IEnumerable<(Event Event, IReadOnlyDictionary<Guid, decimal> Nets)> eventAmounts,
        CancellationToken cancellationToken)
    {
        var events = eventAmounts.SelectMany(eventAmount =>
            {
                cancellationToken.ThrowIfCancellationRequested();
                var (e, nets) = eventAmount;
                return GreedySettler.Match(nets).Select(t => (e.Date, SourceId: e.Id, IsRepayment: false, Transfer: t));
            });
        // A repayment offsets the debt for this pair. Any excess reverses it.
        var repayments = group.Repayments.Select(p =>
            (p.Date, SourceId: p.Id, IsRepayment: true, Transfer: new Transfer(p.ToId, p.FromId, p.Amount)));
        var obligations = new List<AttributedObligation>();
        var residuals = new Dictionary<(Guid From, Guid To), Queue<ObligationPortion>>();
        var cancellations = new List<SettlementEvidence>();

        foreach (var (_, sourceId, isRepayment, transfer) in events.Concat(repayments)
            .OrderBy(source => source.Date).ThenBy(source => source.SourceId).ThenBy(source => source.IsRepayment))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var (from, to, amount) = transfer;
            var obligation = new AttributedObligation(CalculationId.Obligation(obligations.Count + 1),
                isRepayment ? null : sourceId, isRepayment ? sourceId : null, from, to, amount);
            obligations.Add(obligation);
            if (residuals.TryGetValue((to, from), out var opposite))
            {
                while (amount > 0 && opposite.TryPeek(out var prior))
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    var offset = Math.Min(amount, prior.Amount);
                    amount -= offset;
                    prior.Amount -= offset;
                    if (prior.Amount == 0) opposite.Dequeue();
                    cancellations.Add(new(CalculationId.Evidence(cancellations.Count + 1), EvidenceKind.Cancellation, offset,
                        Array.AsReadOnly(new[] { prior.Obligation.Leg, obligation.Leg })));
                }
            }
            if (amount == 0) continue;
            if (!residuals.TryGetValue((from, to), out var queue))
                residuals[(from, to)] = queue = new();
            queue.Enqueue(new(obligation, amount));
        }

        var remaining = residuals.Values.SelectMany(queue => queue).OrderBy(p => p.Obligation.Id).ToArray();
        var transfers = remaining.GroupBy(p => (p.Obligation.FromId, p.Obligation.ToId))
            .OrderBy(pair => pair.Key.FromId).ThenBy(pair => pair.Key.ToId)
            .Select(pair => new Transfer(pair.Key.FromId, pair.Key.ToId, pair.Sum(p => p.Amount)))
            .ToArray();
        return new(obligations.AsReadOnly(), remaining, Array.AsReadOnly(transfers), cancellations.AsReadOnly());
    }
}

internal sealed class ObligationPortion(AttributedObligation obligation, decimal amount)
{
    public AttributedObligation Obligation { get; } = obligation;
    public decimal Amount { get; set; } = amount;
}

internal sealed record DirectObligations(
    IReadOnlyList<AttributedObligation> Obligations,
    IReadOnlyList<ObligationPortion> Residuals,
    IReadOnlyList<Transfer> Transfers,
    IReadOnlyList<SettlementEvidence> Cancellations);
