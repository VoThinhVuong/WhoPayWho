using System.Text.Json.Serialization;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

/// <summary>Positive means the member is owed money.</summary>
public sealed record BalanceResponse(int MemberId, string Name, decimal Balance);

public sealed record SettlementResponse(string Mode, string Currency, int[] IncludedEventIds,
    IReadOnlyList<Transfer> Transfers, string? Note, string PreviewVersion);

public sealed record IncludedEventSummary(int Id, string Title, DateOnly Date, decimal Total);

public sealed record LiveSettlementResponse(string Mode, string Currency, int[] IncludedEventIds,
    IReadOnlyList<Transfer> Transfers, string? Note, string PreviewVersion,
    IReadOnlyList<Member> Members, IncludedEventSummary[] IncludedEvents, string GroupRevision);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record FinaliseRequest(string Mode, string PreviewVersion);

public sealed record ExplanationLine(int EventId, string Title, DateOnly Date, decimal Paid, decimal Share,
    decimal Net, IReadOnlyList<Item> Items, decimal RunningBalance);

public sealed record ExplanationResponse(Member Member, ExplanationLine[] Events, decimal Balance,
    IReadOnlyList<ExplainedTransfer> Transfers);

public sealed record LiveExplanationResponse(Member Member, ExplanationLine[] Events, decimal Balance,
    IReadOnlyList<ExplainedTransfer> Transfers, string GroupRevision);

/// <summary>Complete result as reviewed, independent of subsequent changes to source events.</summary>
public sealed record SettlementSnapshot(int SchemaVersion, DateTimeOffset SettledAt, SettlementResponse Preview,
    IReadOnlyList<Event> Events, ExplanationResponse[] Explanations);
