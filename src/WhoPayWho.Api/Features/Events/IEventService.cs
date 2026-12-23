namespace WhoPayWho.Api.Features.Events;

public interface IEventService
{
    Task<EventResponse?> Create(int groupId, CreateEventRequest request, CancellationToken ct);
    Task<List<EventResponse>?> List(int groupId, CancellationToken ct);
    Task<EventResponse?> Get(int groupId, int id, CancellationToken ct);
    Task<bool> Remove(int groupId, int id, CancellationToken ct);
}
