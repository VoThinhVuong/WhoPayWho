using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Api.Features.Settlements;

namespace WhoPayWho.Api.Features.Groups;

public static class GroupEndpoints
{
    public static void MapGroups(this WebApplication app)
    {
        var groups = app.MapGroup("/groups").RequireAuthorization();
        groups.AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(http.Request.Method) &&
                !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return Results.Problem(statusCode: 400, detail: "Refresh the page and try again.");
            return await next(invocation);
        });

        var member = groups.MapGroup("/{groupId:int}");
        member.AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            var db = http.RequestServices.GetRequiredService<AppDbContext>();
            var userId = UserId(http.User);
            var groupId = int.Parse(http.Request.RouteValues["groupId"]!.ToString()!);
            if (!await db.Memberships.AnyAsync(m => m.GroupId == groupId && m.UserId == userId, http.RequestAborted))
                return Results.NotFound();
            return await next(invocation);
        });
        member.MapMembers();
        member.MapMemberClaims();
        member.MapEvents();
        member.MapSettlements();

        groups.MapGet("", (ClaimsPrincipal user, IGroupService service, CancellationToken ct) => service.Groups(UserId(user), ct))
            .WithSummary("List my groups in ID order.");

        member.MapGet("", async Task<Results<Ok<GroupResponse>, NotFound>>
            (int groupId, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
                await service.Group(groupId, UserId(user), ct) is { } group ? TypedResults.Ok(group) : TypedResults.NotFound())
            .WithSummary("Get one group and its settlement mode.");

        groups.MapPost("", async (ClaimsPrincipal user, CreateNameRequest request, IGroupService service, CancellationToken ct) =>
        {
            var group = await service.CreateGroup(request, UserId(user), user.Identity!.Name!, ct);
            return TypedResults.Created($"/groups/{group.Id}", group);
        }).WithSummary("Create a group with a unique name.").ProducesProblem(400).ProducesProblem(409);
    }

    private static int UserId(ClaimsPrincipal user) => int.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
