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
                return Results.Problem(statusCode: 400, detail: "Refresh the page and try again.",
                    extensions: new Dictionary<string, object?> { ["code"] = "csrf" });
            return await next(invocation);
        });

        var member = groups.MapGroup("/{groupId:guid}");
        member.AddEndpointFilter(GroupAccess.Invoke);
        member.MapManagement();
        app.MapDashboard();
        member.MapMembers();
        member.MapMemberClaims();
        member.MapCurrencies();
        member.MapEvents();
        member.MapSettlements();

        groups.MapGet("", (ClaimsPrincipal user, IGroupService service, CancellationToken ct) => service.Groups(UserId(user), ct))
            .WithSummary("List my groups in ID order.");

        member.MapGet("", async Task<Results<Ok<GroupResponse>, NotFound>>
            (Guid groupId, ClaimsPrincipal user, IGroupService service, CancellationToken ct) =>
                await service.Group(groupId, UserId(user), ct) is { } group ? TypedResults.Ok(group) : TypedResults.NotFound())
            .WithMetadata(new AllowPendingReview()).WithSummary("Get one group and its settlement mode.");

        groups.MapPost("", async (ClaimsPrincipal user, CreateGroupRequest request, IGroupService service, CancellationToken ct) =>
        {
            var group = await service.CreateGroup(request, UserId(user), user.Identity!.Name!, ct);
            return TypedResults.Created($"/groups/{group.Id}", group);
        }).WithSummary("Create a group and optional initial members.").ProducesProblem(400).ProducesProblem(409);
    }

    private static Guid UserId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
