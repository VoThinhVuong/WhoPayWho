namespace WhoPayWho.Core;

public sealed record AttributedObligation(
    int Id, int? EventId, int? RepaymentId, int FromId, int ToId, decimal Amount)
{
    internal EvidenceLeg Leg => new(FromId, ToId, Id, null);
}

public enum EvidenceKind { Cancellation, Direct, Chain, Reassignment }

// Transfer legs run opposite to the suggested transfer to close the original obligations into cycles.
public sealed record EvidenceLeg(int FromId, int ToId, int? ObligationId, int? TransferId);

public sealed record SettlementEvidence(int Id, EvidenceKind Kind, decimal Amount, IReadOnlyList<EvidenceLeg> Legs);

public sealed class SettlementCalculationException(string message, Exception? innerException = null)
    : Exception(message, innerException);

public sealed class SettlementCalculation
{
    internal SettlementCalculation(IReadOnlyDictionary<int, decimal> balances, IReadOnlyList<Transfer> transfers,
        DirectObligations direct, IReadOnlyList<SettlementEvidence> evidence,
        IReadOnlyDictionary<int, Member> members, IReadOnlyDictionary<int, IReadOnlyList<EventLine>> timelines,
        IReadOnlyList<Repayment> repayments)
    {
        Balances = balances;
        Transfers = transfers;
        Obligations = direct.Obligations;
        Evidence = evidence;
        Timeline = timelines;
        Members = members;
        Repayments = repayments;
        DirectPairs = direct.Transfers.Select(t => (t.FromId, t.ToId)).ToHashSet();
    }

    public IReadOnlyDictionary<int, decimal> Balances { get; }
    // The stable transfer ID is its one-based position in this list.
    public IReadOnlyList<Transfer> Transfers { get; }
    public IReadOnlyList<AttributedObligation> Obligations { get; }
    public IReadOnlyList<SettlementEvidence> Evidence { get; }
    internal IReadOnlyDictionary<int, IReadOnlyList<EventLine>> Timeline { get; }
    internal IReadOnlyDictionary<int, Member> Members { get; }
    internal IReadOnlyList<Repayment> Repayments { get; }
    internal IReadOnlySet<(int, int)> DirectPairs { get; }

    public IReadOnlyList<SettlementEvidence> EvidenceFor(int memberId) =>
        Array.AsReadOnly(Evidence.Where(cycle => cycle.Legs.Any(leg => leg.FromId == memberId || leg.ToId == memberId))
            .ToArray());
}
