using Microsoft.AspNetCore.Http.HttpResults;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public static class SettlementEndpoints
{
    public static void MapSettlements(this WebApplication app)
    {
        var groups = app.MapGroup("/groups/{groupId:int}");
        groups.MapGet("/balances", async Task<Results<Ok<BalanceResponse[]>, NotFound>>
            (int groupId, ISettlementService service, CancellationToken ct) =>
        {
            var group = await service.Load(groupId, null, ct);
            if (group is null) return TypedResults.NotFound();
            var balances = BalanceCalculator.Balances(group);
            return TypedResults.Ok(group.Members.Select(m => new BalanceResponse(m.Id, m.Name, balances[m.Id])).ToArray());
        }).WithSummary("Calculate each member's outstanding balance.");

        groups.MapGet("/settlements", async Task<Results<Ok<SettlementResponse>, NotFound>>
            (int groupId, SettlementMode? mode, ISettlementService service, CancellationToken ct) =>
        {
            var group = await service.Load(groupId, mode, ct);
            if (group is null) return TypedResults.NotFound();
            var transfers = Explainer.SettlerFor(group.Mode).Settle(group);
            var note = group.Mode == SettlementMode.Direct && group.Events.Any(e => e.Payments.Count > 1)
                ? "With several payers, a fixed matching order determines who pays whom. Other matches can be equally fair."
                : null;
            return TypedResults.Ok(new SettlementResponse(group.Mode.ToString(), transfers, note));
        }).WithSummary("Suggest payments without recording them.").ProducesProblem(400);

        groups.MapGet("/members/{id:int}/explanation", async Task<Results<Ok<Explanation>, NotFound>>
            (int groupId, int id, SettlementMode? mode, ISettlementService service, CancellationToken ct) =>
        {
            var group = await service.Load(groupId, mode, ct);
            if (group is null || !group.Members.Any(m => m.Id == id)) return TypedResults.NotFound();
            return TypedResults.Ok(Explainer.Explain(group, id));
        }).WithSummary("Explain a member's events, repayments and remaining transfers.").ProducesProblem(400);

        groups.MapPost("/repayments", async Task<Results<Created<Repayment>, NotFound>>
            (int groupId, CreateRepaymentRequest request, ISettlementService service, CancellationToken ct) =>
        {
            var payment = await service.Record(groupId, request, ct);
            if (payment is null) return TypedResults.NotFound();
            return TypedResults.Created($"/groups/{groupId}/repayments/{payment.Id}", payment);
        }).WithSummary("Record money already paid back.").ProducesProblem(400);

        groups.MapGet("/repayments/{id:int}", async Task<Results<Ok<Repayment>, NotFound>>
            (int groupId, int id, ISettlementService service, CancellationToken ct) =>
                await service.GetRepayment(groupId, id, ct) is { } payment ? TypedResults.Ok(payment) : TypedResults.NotFound())
            .WithSummary("Read a recorded repayment.");
    }
}
