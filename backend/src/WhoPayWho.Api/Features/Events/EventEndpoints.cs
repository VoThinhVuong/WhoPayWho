using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;

namespace WhoPayWho.Api.Features.Events;

public static class EventEndpoints
{
    public static void MapEvents(this RouteGroupBuilder app)
    {
        var events = app.MapGroup("/events");
        events.MapPost("/preview", async Task<Results<Ok<EventPreviewResponse>, NotFound>>
            (Guid groupId, CreateEventRequest request, IEventService service, CancellationToken ct) =>
                await service.Preview(groupId, request, ct) is { } result ? TypedResults.Ok(result) : TypedResults.NotFound())
            .WithSummary("Preview each member's change in balance without saving.").Produces<EventValidationProblem>(400, "application/problem+json");

        events.MapPost("", async Task<Results<Created<EventResponse>, NotFound>>
            (Guid groupId, CreateEventRequest request, IEventService service, CancellationToken ct) =>
        {
            var result = await service.Create(groupId, request, ct);
            if (result is null) return TypedResults.NotFound();
            return TypedResults.Created($"/groups/{groupId}/events/{result.Id}", result);
        }).WithSummary("Validate and save a bill or refund.").Produces<EventValidationProblem>(400, "application/problem+json");

        events.MapGet("", async Task<Results<Ok<List<EventResponse>>, NotFound>>
            (Guid groupId, IEventService service, CancellationToken ct) =>
                await service.List(groupId, ct) is { } list ? TypedResults.Ok(list) : TypedResults.NotFound())
            .WithSummary("List this group's events in ID order.");

        events.MapGet("/{id:guid}", async Task<Results<Ok<EventDetailResponse>, NotFound>>
            (Guid groupId, Guid id, IEventService service, CancellationToken ct) =>
                await service.Get(groupId, id, ct) is { } result ? TypedResults.Ok(result) : TypedResults.NotFound())
            .WithSummary("Read one event including its split inputs and calculated shares.");

        events.MapPut("/{id:guid}", async Task<Results<Ok<EventResponse>, NotFound>>
            (Guid groupId, Guid id, CreateEventRequest request, IEventService service, CancellationToken ct) =>
                await service.Replace(groupId, id, request, ct) is { } result ? TypedResults.Ok(result) : TypedResults.NotFound())
            .WithSummary("Replace all inputs of an unchecked event.").Produces<EventValidationProblem>(400, "application/problem+json").ProducesProblem(409);

        events.MapPatch("/{id:guid}/accounting", async Task<Results<Ok<EventResponse>, NotFound, ForbidHttpResult>>
            (Guid groupId, Guid id, EventAccountingRequest request, ClaimsPrincipal user,
             AppDbContext db, IEventService service, CancellationToken ct) =>
        {
            Guid userId = Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
            if (!await db.Groups.AnyAsync(g => g.Id == groupId && g.CreatorUserId == userId, ct))
                return TypedResults.Forbid();
            var result = await service.SetAccounting(groupId, id, request.IsAccountedFor, ct);
            return result is null ? TypedResults.NotFound() : TypedResults.Ok(result);
        }).WithSummary("Creator only. Exclude an event or restore it to active balances.").ProducesProblem(400);

        events.MapDelete("/{id:guid}", async Task<Results<NoContent, NotFound>>
            (Guid groupId, Guid id, IEventService service, CancellationToken ct) =>
                await service.Remove(groupId, id, ct) ? TypedResults.NoContent() : TypedResults.NotFound())
            .WithSummary("Remove an unchecked event and its payments, participants and items.").ProducesProblem(409);
    }
}
