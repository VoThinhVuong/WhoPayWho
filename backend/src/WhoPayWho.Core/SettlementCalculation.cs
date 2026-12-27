namespace WhoPayWho.Core;

// References are scoped to a calculation and stable across repeated previews.
public static class CalculationId
{
    public static Guid Obligation(int ordinal) => Create(ordinal, 1);
    public static Guid Transfer(int ordinal) => Create(ordinal, 2);
    public static Guid Evidence(int ordinal) => Create(ordinal, 3);
    private static Guid Create(int ordinal, byte kind) =>
        new(ordinal, 0, unchecked((short)0x8000), 0x80, 0, 0, 0, 0, 0, 0, kind);
    internal static int Index(Guid id) => BitConverter.ToInt32(id.ToByteArray()) - 1;
}

public sealed record AttributedObligation(
    Guid Id, Guid? EventId, Guid? RepaymentId, Guid FromId, Guid ToId, decimal Amount)
{
    internal EvidenceLeg Leg => new(FromId, ToId, Id, null);
}

public enum EvidenceKind { Cancellation, Direct, Chain, Reassignment }

// Transfer legs run opposite to the suggested transfer to close the original obligations into cycles.
public sealed record EvidenceLeg(Guid FromId, Guid ToId, Guid? ObligationId, Guid? TransferId);

public sealed record SettlementEvidence(Guid Id, EvidenceKind Kind, decimal Amount, IReadOnlyList<EvidenceLeg> Legs);

public sealed class SettlementCalculationException(string message, Exception? innerException = null)
    : Exception(message, innerException);

public sealed class SettlementCalculation
{
    internal SettlementCalculation(IReadOnlyDictionary<Guid, decimal> balances, IReadOnlyList<Transfer> transfers,
        DirectObligations direct, IReadOnlyList<SettlementEvidence> evidence,
        IReadOnlyDictionary<Guid, Member> members, IReadOnlyDictionary<Guid, IReadOnlyList<EventLine>> timelines,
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

    public IReadOnlyDictionary<Guid, decimal> Balances { get; }
    // The stable transfer ID is its one-based position in this list.
    public IReadOnlyList<Transfer> Transfers { get; }
    public IReadOnlyList<AttributedObligation> Obligations { get; }
    public IReadOnlyList<SettlementEvidence> Evidence { get; }
    internal IReadOnlyDictionary<Guid, IReadOnlyList<EventLine>> Timeline { get; }
    internal IReadOnlyDictionary<Guid, Member> Members { get; }
    internal IReadOnlyList<Repayment> Repayments { get; }
    internal IReadOnlySet<(Guid, Guid)> DirectPairs { get; }

    public IReadOnlyList<SettlementEvidence> EvidenceFor(Guid memberId) =>
        Array.AsReadOnly(Evidence.Where(cycle => cycle.Legs.Any(leg => leg.FromId == memberId || leg.ToId == memberId))
            .ToArray());
}
