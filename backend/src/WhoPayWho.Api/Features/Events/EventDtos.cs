using Microsoft.AspNetCore.Mvc;
using System.Text.Json.Serialization;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Events;

/// <summary>A bill or refund. All member IDs are membership IDs in the route's group.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateEventRequest(string Title, DateOnly Date, decimal Total,
    SplitMethod Split, Payment[] Payments, Participant[] Participants, Itemization? Itemization = null, decimal? OriginalTotal = null,
    ExchangeRate? Rate = null, Guid? EditingId = null);

/// <summary>Saved event inputs, without calculated shares.</summary>
public sealed record EventResponse(Guid Id, string Title, DateOnly Date, decimal Total,
    SplitMethod Split, IReadOnlyList<Payment> Payments, IReadOnlyList<Participant> Participants,
    Itemization? Itemization, bool IsAccountedFor, decimal? OriginalTotal = null, CurrencyConversion? Conversion = null);

public sealed record EventDetailResponse(Guid Id, string Title, DateOnly Date, decimal Total,
    SplitMethod Split, IReadOnlyList<Payment> Payments, IReadOnlyList<Participant> Participants,
    Itemization? Itemization, bool IsAccountedFor, IReadOnlyList<EventPreviewMember> Members, string GroupRevision, decimal? OriginalTotal = null, CurrencyConversion? Conversion = null);

public sealed class EventValidationProblem : ProblemDetails
{
    public required string Code { get; init; }
    public required IReadOnlyList<EventValidationIssue> Issues { get; init; }
}

internal sealed class EventValidationException(IReadOnlyList<EventValidationIssue> issues)
    : DomainException(issues.Select(issue => issue.Message).ToArray())
{
    public IReadOnlyList<EventValidationIssue> Issues { get; } = issues;
}

public sealed record EventPreviewResponse(IReadOnlyList<EventPreviewMember> Members);
public sealed record EventPreviewMember(Guid MemberId, decimal Paid, decimal Share, decimal Net);

/// <summary>Only the creator may change which events count toward active balances.</summary>
public sealed record EventAccountingRequest([property: JsonRequired] bool IsAccountedFor);
