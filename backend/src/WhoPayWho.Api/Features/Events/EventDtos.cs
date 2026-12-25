using System.Text.Json.Serialization;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Events;

/// <summary>A bill or refund. All member IDs are membership IDs in the route's group.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateEventRequest(string Title, DateOnly Date, decimal Total,
    SplitMethod Split, Payment[] Payments, Participant[] Participants, Itemization? Itemization = null);

/// <summary>Saved event inputs, without calculated shares.</summary>
public sealed record EventResponse(int Id, string Title, DateOnly Date, decimal Total,
    SplitMethod Split, IReadOnlyList<Payment> Payments, IReadOnlyList<Participant> Participants,
    Itemization? Itemization, bool IsAccountedFor);

public sealed record EventPreviewResponse(IReadOnlyList<EventPreviewMember> Members);
public sealed record EventPreviewMember(int MemberId, decimal Paid, decimal Share, decimal Net);

/// <summary>Only the creator may change which events count toward active balances.</summary>
public sealed record EventAccountingRequest([property: JsonRequired] bool IsAccountedFor);
