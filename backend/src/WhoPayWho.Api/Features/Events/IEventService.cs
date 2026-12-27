namespace WhoPayWho.Api.Features.Events;

public interface IEventService
{
    Task<EventPreviewResponse?> Preview(Guid groupId, CreateEventRequest request, CancellationToken ct);
    Task<EventResponse?> Replace(Guid groupId, Guid id, CreateEventRequest request, CancellationToken ct);
    Task<EventResponse?> SetAccounting(Guid groupId, Guid id, bool isAccountedFor, CancellationToken ct);
    Task<EventResponse?> Create(Guid groupId, CreateEventRequest request, CancellationToken ct);
    Task<List<EventResponse>?> List(Guid groupId, CancellationToken ct);
    Task<EventDetailResponse?> Get(Guid groupId, Guid id, CancellationToken ct);
    Task<bool> Remove(Guid groupId, Guid id, CancellationToken ct);
}
