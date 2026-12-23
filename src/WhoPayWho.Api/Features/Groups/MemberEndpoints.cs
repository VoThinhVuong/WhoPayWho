using Microsoft.AspNetCore.Http.HttpResults;

namespace WhoPayWho.Api.Features.Groups;

public static class MemberEndpoints
{
    public static void MapMembers(this WebApplication app)
    {
        var members = app.MapGroup("/groups/{groupId:int}/members");
        members.MapGet("", async Task<Results<Ok<List<MemberResponse>>, NotFound>>
            (int groupId, IGroupService service, CancellationToken ct) =>
                await service.Members(groupId, ct) is { } list ? TypedResults.Ok(list) : TypedResults.NotFound())
            .WithSummary("List members in membership ID order.");

        members.MapGet("/{id:int}", async Task<Results<Ok<MemberResponse>, NotFound>>
            (int groupId, int id, IGroupService service, CancellationToken ct) =>
                await service.Member(groupId, id, ct) is { } member ? TypedResults.Ok(member) : TypedResults.NotFound())
            .WithSummary("Get a member of this group.");

        members.MapPost("", async Task<Results<Created<MemberResponse>, NotFound>>
            (int groupId, CreateNameRequest request, IGroupService service, CancellationToken ct) =>
        {
            var member = await service.AddMember(groupId, request, ct);
            if (member is null) return TypedResults.NotFound();
            return TypedResults.Created($"/groups/{groupId}/members/{member.Id}", member);
        }).WithSummary("Add a new person to this group.").ProducesProblem(400).ProducesProblem(409);
    }
}
