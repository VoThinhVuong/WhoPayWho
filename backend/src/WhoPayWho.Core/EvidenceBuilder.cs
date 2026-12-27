namespace WhoPayWho.Core;

internal static class EvidenceBuilder
{
    public static IReadOnlyList<SettlementEvidence> Build(IReadOnlyDictionary<Guid, decimal> balances,
        DirectObligations direct, IReadOnlyList<Transfer> transfers, CancellationToken cancellationToken)
    {
        var evidence = new List<SettlementEvidence>(direct.Cancellations);
        var obligations = direct.Residuals.Select(portion => new Edge(portion.Obligation.Leg, portion.Amount)).ToArray();
        var reversed = transfers.Select((transfer, index) => new Edge(
            new(transfer.ToId, transfer.FromId, null, CalculationId.Transfer(index + 1)), transfer.Amount)).ToArray();

        // Preserve familiar pairs before decomposing the rest of the graph.
        var byPair = obligations.GroupBy(edge => (edge.Leg.FromId, edge.Leg.ToId))
            .ToDictionary(edges => edges.Key, edges => new Queue<Edge>(edges));
        foreach (var edge in reversed)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!byPair.TryGetValue((edge.Leg.ToId, edge.Leg.FromId), out var pair)) continue;
            while (edge.Amount > 0 && pair.TryPeek(out var original))
            {
                cancellationToken.ThrowIfCancellationRequested();
                Consume([original, edge]);
                if (original.Amount == 0) pair.Dequeue();
            }
        }

        var outgoing = obligations.Concat(reversed).Where(edge => edge.Amount > 0)
            .GroupBy(edge => edge.Leg.FromId).OrderBy(edges => edges.Key)
            .ToDictionary(edges => edges.Key, edges => new Queue<Edge>(edges));
        var positions = new Dictionary<Guid, int>(balances.Count);
        var path = new List<Edge>(balances.Count);
        Edge? Next(Guid from)
        {
            if (!outgoing.TryGetValue(from, out var edges)) return null;
            while (edges.TryPeek(out var edge))
            {
                if (edge.Amount > 0) return edge;
                edges.Dequeue();
            }
            return null;
        }

        foreach (var start in outgoing.Keys)
        {
            while (Next(start) is not null)
            {
                cancellationToken.ThrowIfCancellationRequested();
                positions.Clear();
                path.Clear();
                var current = start;
                while (positions.TryAdd(current, path.Count))
                {
                    var next = Next(current)
                        ?? throw new SettlementCalculationException("The settlement evidence has an open path.");
                    path.Add(next);
                    current = next.Leg.ToId;
                }
                Consume(path.Skip(positions[current]).ToArray());
            }
        }
        Verify(balances, direct.Obligations, transfers, evidence, cancellationToken);
        return evidence.AsReadOnly();

        void Consume(Edge[] cycle)
        {
            var amount = cycle.Min(edge => edge.Amount);
            foreach (var edge in cycle) edge.Amount -= amount;
            var transferCount = cycle.Count(edge => edge.Leg.TransferId is not null);
            var kind = transferCount switch
            {
                0 => EvidenceKind.Cancellation,
                1 when cycle.Length == 2 => EvidenceKind.Direct,
                1 => EvidenceKind.Chain,
                _ => EvidenceKind.Reassignment
            };
            // Start at an obligation so direct and chain evidence reads in payment order.
            var start = transferCount == 1 ? Array.FindIndex(cycle, edge => edge.Leg.TransferId is not null) + 1 : 0;
            var legs = Enumerable.Range(0, cycle.Length).Select(i => cycle[(start + i) % cycle.Length].Leg).ToArray();
            evidence.Add(new(CalculationId.Evidence(evidence.Count + 1), kind, amount, Array.AsReadOnly(legs)));
        }
    }

    private static void Verify(IReadOnlyDictionary<Guid, decimal> balances, IReadOnlyList<AttributedObligation> obligations,
        IReadOnlyList<Transfer> transfers, IReadOnlyList<SettlementEvidence> evidence, CancellationToken cancellationToken)
    {
        var originalAmounts = obligations.Select(o => o.Amount).ToArray();
        var transferAmounts = transfers.Select(t => t.Amount).ToArray();
        var replay = balances.Keys.ToDictionary(id => id, _ => 0m);
        foreach (var cycle in evidence)
        {
            cancellationToken.ThrowIfCancellationRequested();
            for (var i = 0; i < cycle.Legs.Count; i++)
            {
                var leg = cycle.Legs[i];
                if (cycle.Amount <= 0 || leg.FromId == leg.ToId ||
                    leg.ToId != cycle.Legs[(i + 1) % cycle.Legs.Count].FromId)
                    throw Incomplete();
                if (leg.ObligationId is Guid id)
                {
                    var source = obligations[CalculationId.Index(id)];
                    if (source.FromId != leg.FromId || source.ToId != leg.ToId) throw Incomplete();
                    originalAmounts[CalculationId.Index(id)] -= cycle.Amount;
                    // Cancellations have no net effect. Omitting them avoids
                    // large transient sums when old obligations offset each other.
                    if (cycle.Kind != EvidenceKind.Cancellation)
                    {
                        replay[source.FromId] -= cycle.Amount;
                        replay[source.ToId] += cycle.Amount;
                    }
                }
                else if (leg.TransferId is Guid transferId)
                {
                    var transfer = transfers[CalculationId.Index(transferId)];
                    if (transfer.FromId != leg.ToId || transfer.ToId != leg.FromId) throw Incomplete();
                    transferAmounts[CalculationId.Index(transferId)] -= cycle.Amount;
                }
                else throw Incomplete();
            }
        }
        if (originalAmounts.Any(amount => amount != 0) || transferAmounts.Any(amount => amount != 0) ||
            balances.Any(balance => replay[balance.Key] != balance.Value))
            throw Incomplete();
    }

    private static SettlementCalculationException Incomplete() => new("The settlement evidence is incomplete.");

    private sealed class Edge(EvidenceLeg leg, decimal amount)
    {
        public EvidenceLeg Leg { get; } = leg;
        public decimal Amount { get; set; } = amount;
    }
}
