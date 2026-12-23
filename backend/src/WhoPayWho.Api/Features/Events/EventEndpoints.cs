using Microsoft.AspNetCore.Http.HttpResults;

namespace WhoPayWho.Api.Features.Events;

public static class EventEndpoints
{
    public static void MapEvents(this WebApplication app)
    {
        var events = app.MapGroup("/groups/{groupId:int}/events");
        events.MapPost("", async Task<Results<Created<EventResponse>, NotFound>>
            (int groupId, CreateEventRequest request, IEventService service, CancellationToken ct) =>
        {
            var result = await service.Create(groupId, request, ct);
            if (result is null) return TypedResults.NotFound();
            return TypedResults.Created($"/groups/{groupId}/events/{result.Id}", result);
        }).WithSummary("Validate and save a bill or refund.").ProducesProblem(400);

        events.MapGet("", async Task<Results<Ok<List<EventResponse>>, NotFound>>
            (int groupId, IEventService service, CancellationToken ct) =>
                await service.List(groupId, ct) is { } list ? TypedResults.Ok(list) : TypedResults.NotFound())
            .WithSummary("List this group's events in ID order.");

        events.MapGet("/{id:int}", async Task<Results<Ok<EventResponse>, NotFound>>
            (int groupId, int id, IEventService service, CancellationToken ct) =>
                await service.Get(groupId, id, ct) is { } result ? TypedResults.Ok(result) : TypedResults.NotFound())
            .WithSummary("Read one event including its split inputs.");

        events.MapDelete("/{id:int}", async Task<Results<NoContent, NotFound>>
            (int groupId, int id, IEventService service, CancellationToken ct) =>
                await service.Remove(groupId, id, ct) ? TypedResults.NoContent() : TypedResults.NotFound())
            .WithSummary("Remove an event and its payments, participants and items.");
    }
}
