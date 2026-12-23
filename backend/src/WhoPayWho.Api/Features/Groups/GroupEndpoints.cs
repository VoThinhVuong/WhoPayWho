using Microsoft.AspNetCore.Http.HttpResults;

namespace WhoPayWho.Api.Features.Groups;

public static class GroupEndpoints
{
    public static void MapGroups(this WebApplication app)
    {
        app.MapGet("/groups", (IGroupService service, CancellationToken ct) => service.Groups(ct))
            .WithSummary("List groups in ID order.");

        app.MapGet("/groups/{id:int}", async Task<Results<Ok<GroupResponse>, NotFound>>
            (int id, IGroupService service, CancellationToken ct) =>
                await service.Group(id, ct) is { } group ? TypedResults.Ok(group) : TypedResults.NotFound())
            .WithSummary("Get one group and its settlement mode.");

        app.MapPost("/groups", async (CreateNameRequest request, IGroupService service, CancellationToken ct) =>
        {
            var group = await service.CreateGroup(request, ct);
            return TypedResults.Created($"/groups/{group.Id}", group);
        }).WithSummary("Create a group with a unique name.").ProducesProblem(400).ProducesProblem(409);
    }
}
