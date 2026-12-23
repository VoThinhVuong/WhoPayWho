using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Events;

/// <summary>A bill or refund. All member IDs are membership IDs in the route's group.</summary>
public sealed record CreateEventRequest(string Title, DateOnly Date, decimal Total,
    SplitMethod Split, Payment[] Payments, Participant[] Participants, Itemization? Itemization = null);

/// <summary>Saved event inputs, without calculated shares.</summary>
public sealed record EventResponse(int Id, string Title, DateOnly Date, decimal Total,
    SplitMethod Split, IReadOnlyList<Payment> Payments, IReadOnlyList<Participant> Participants, Itemization? Itemization);
