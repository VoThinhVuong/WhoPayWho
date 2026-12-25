using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;

namespace WhoPayWho.Api.Features.Groups;

public static class MemberEndpoints
{
    private static int UserId(ClaimsPrincipal user) => int.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);

    public static void MapMembers(this RouteGroupBuilder app)
    {
        var members = app.MapGroup("/members");
        members.MapGet("", (int groupId, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
            service.Members(groupId, UserId(user), ct)).WithSummary("List members in membership ID order.");

        members.MapGet("/{id:int}", async Task<Results<Ok<MemberResponse>, NotFound>>
            (int groupId, int id, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
                (await service.Members(groupId, UserId(user), ct, id)).SingleOrDefault() is { } member
                    ? TypedResults.Ok(member) : TypedResults.NotFound());

        members.MapPost("", async (int groupId, CreateNameRequest request, ClaimsPrincipal user,
            IGroupService service, CancellationToken ct) =>
        {
            var member = (await service.AddMembers(groupId, UserId(user), [request.Name ?? ""], ct)).Single();
            return TypedResults.Created($"/groups/{groupId}/members/{member.Id}", member);
        }).ProducesProblem(400).ProducesProblem(409);

        members.MapPost("/batch", async (int groupId, AddMembersRequest request, ClaimsPrincipal user,
            IGroupService service, CancellationToken ct) =>
        {
            var added = await service.AddMembers(groupId, UserId(user), request.Names, ct);
            return TypedResults.Created($"/groups/{groupId}/members", added);
        }).ProducesProblem(400).ProducesProblem(409);

        members.MapPatch("/{id:int}", async Task<Results<Ok<MemberResponse>, NotFound, ProblemHttpResult>>
            (int groupId, int id, CreateNameRequest request, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
        {
            var member = await service.Rename(groupId, UserId(user), id, request, ct);
            if (member == null) return TypedResults.NotFound();
            return member.CanRename ? TypedResults.Ok(member) : TypedResults.Problem(statusCode: 403);
        }).ProducesProblem(400).ProducesProblem(403).ProducesProblem(409);
    }
}
