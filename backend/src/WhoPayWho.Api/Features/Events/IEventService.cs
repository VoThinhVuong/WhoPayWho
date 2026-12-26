namespace WhoPayWho.Api.Features.Events;

public interface IEventService
{
    Task<EventPreviewResponse?> Preview(int groupId, CreateEventRequest request, CancellationToken ct);
    Task<EventResponse?> Replace(int groupId, int id, CreateEventRequest request, CancellationToken ct);
    Task<EventResponse?> SetAccounting(int groupId, int id, bool isAccountedFor, CancellationToken ct);
    Task<EventResponse?> Create(int groupId, CreateEventRequest request, CancellationToken ct);
    Task<List<EventResponse>?> List(int groupId, CancellationToken ct);
    Task<EventDetailResponse?> Get(int groupId, int id, CancellationToken ct);
    Task<bool> Remove(int groupId, int id, CancellationToken ct);
}
