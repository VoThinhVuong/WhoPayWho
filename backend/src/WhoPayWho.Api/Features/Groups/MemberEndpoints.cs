using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;

namespace WhoPayWho.Api.Features.Groups;

public static class MemberEndpoints
{
    private static Guid UserId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);

    public static void MapMembers(this RouteGroupBuilder app)
    {
        var members = app.MapGroup("/members");
        members.MapGet("", (Guid groupId, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
            service.Members(groupId, UserId(user), ct)).WithSummary("List members in membership ID order.");

        members.MapGet("/{id:guid}", async Task<Results<Ok<MemberResponse>, NotFound>>
            (Guid groupId, Guid id, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
                (await service.Members(groupId, UserId(user), ct, id)).SingleOrDefault() is { } member
                    ? TypedResults.Ok(member) : TypedResults.NotFound());

        members.MapPost("", async (Guid groupId, CreateNameRequest request, ClaimsPrincipal user,
            IGroupService service, CancellationToken ct) =>
        {
            var member = (await service.AddMembers(groupId, UserId(user), [request.Name ?? ""], ct)).Single();
            return TypedResults.Created($"/groups/{groupId}/members/{member.Id}", member);
        }).ProducesProblem(400).ProducesProblem(409);

        members.MapPost("/batch", async (Guid groupId, AddMembersRequest request, ClaimsPrincipal user,
            IGroupService service, CancellationToken ct) =>
        {
            var added = await service.AddMembers(groupId, UserId(user), request.Names, ct);
            return TypedResults.Created($"/groups/{groupId}/members", added);
        }).ProducesProblem(400).ProducesProblem(409);

        members.MapPatch("/{id:guid}", async Task<Results<Ok<MemberResponse>, NotFound, ProblemHttpResult>>
            (Guid groupId, Guid id, CreateNameRequest request, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
        {
            var member = await service.Rename(groupId, UserId(user), id, request, ct);
            if (member == null) return TypedResults.NotFound();
            return member.CanRename ? TypedResults.Ok(member) : TypedResults.Problem(statusCode: 403);
        }).ProducesProblem(400).ProducesProblem(403).ProducesProblem(409);
    }
}
