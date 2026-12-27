using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public static class SettlementEndpoints
{
    public static void MapSettlements(this RouteGroupBuilder groups)
    {
        groups.MapGet("/balances", async (Guid groupId, ISettlementService service, CancellationToken ct) =>
        {
            var group = await service.Load(groupId, null, ct);
            var balances = BalanceCalculator.Balances(group);
            return group.Members.Select(m => new BalanceResponse(m.Id, m.Name, balances[m.Id])).ToArray();
        }).WithSummary("Calculate each member's outstanding balance.");

        groups.MapGet("/settlements", (Guid groupId, SettlementMode? mode, ISettlementService service, CancellationToken ct) =>
            service.Preview(groupId, mode, ct))
            .WithSummary("Preview transfers for all unchecked events.").ProducesProblem(400).ProducesProblem(503);

        groups.MapGet("/members/{id:guid}/explanation", async Task<Results<Ok<LiveExplanationResponse>, NotFound>>
            (Guid groupId, Guid id, SettlementMode? mode, ISettlementService service, CancellationToken ct) =>
        {
            var explanation = await service.ExplainCurrent(groupId, id, mode, ct);
            return explanation is null ? TypedResults.NotFound() : TypedResults.Ok(explanation);
        }).WithSummary("Explain a member's current balance and transfers.").ProducesProblem(400).ProducesProblem(503);

        groups.MapPost("/settlements/finalise", async Task<Results<Ok<SettlementSnapshot>, ProblemHttpResult>>
            (Guid groupId, ClaimsPrincipal user, FinaliseRequest request, ISettlementService service, CancellationToken ct) =>
        {
            var userId = Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
            var snapshot = await service.Finalise(groupId, userId, request, ct);
            return snapshot is null ? TypedResults.Problem(statusCode: 403) : TypedResults.Ok(snapshot);
        }).WithSummary("Save the reviewed transfers and check the included events.")
            .ProducesProblem(400).ProducesProblem(403).ProducesProblem(409).ProducesProblem(503);

        groups.MapGet("/settlements/latest", async Task<Results<Ok<SettlementSnapshot>, NoContent>>
            (Guid groupId, ISettlementService service, CancellationToken ct) =>
                await service.Latest(groupId, ct) is { } snapshot ? TypedResults.Ok(snapshot) : TypedResults.NoContent())
            .WithSummary("Read the most recently finalised result, if any.");
    }
}
