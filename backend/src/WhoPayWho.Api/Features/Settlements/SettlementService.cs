using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Api.Features.Groups;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public sealed class SettlementService(AppDbContext db, SettlementCalculator calculate) : ISettlementService
{
    // Larger groups can each allocate several MiB of subset tables. Bound that work per process.
    private const int LargeGroupSize = 17;
    private static readonly SemaphoreSlim LargeCalculations = new(4, 4);

    private static readonly JsonSerializerOptions SnapshotJson = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter<SplitMethod>(), new JsonStringEnumConverter<EvidenceKind>() }
    };

    internal static IQueryable<GroupRow> ActiveRows(AppDbContext db) => db.Groups.AsSplitQuery()
        .Include(g => g.Memberships)
        .Include(g => g.Events.Where(e => !e.IsAccountedFor)).ThenInclude(e => e.Payments)
        .Include(g => g.Events.Where(e => !e.IsAccountedFor)).ThenInclude(e => e.Participants)
        .Include(g => g.Events.Where(e => !e.IsAccountedFor)).ThenInclude(e => e.Items);

    public static Group ActiveGroup(GroupRow row, SettlementMode? mode = null)
    {
        if (mode.HasValue && !Enum.IsDefined(mode.Value))
            throw new DomainException("Mode must be Simplified or Direct.");
        return new Group(row.Id, row.Name,
            [.. row.Memberships.OrderBy(m => m.Id).Select(m => new Member(m.Id, m.Name))],
            [.. row.Events.Where(e => !e.IsAccountedFor).OrderBy(e => e.Date).ThenBy(e => e.Id).Select(e => e.ToEvent())],
            mode ?? row.Mode) { Currency = row.Currency };
    }

    public async Task<Group> Load(Guid groupId, SettlementMode? mode, CancellationToken ct) =>
        ActiveGroup(await ActiveRows(db).AsNoTracking().SingleAsync(g => g.Id == groupId, ct), mode);

    private async ValueTask<SettlementCalculation> Calculate(Group group, CancellationToken ct)
    {
        if (group.Mode != SettlementMode.Simplified || group.Members.Count < LargeGroupSize)
            return calculate(group, ct);

        await LargeCalculations.WaitAsync(ct);
        try { return calculate(group, ct); }
        finally { LargeCalculations.Release(); }
    }

    public async Task<LiveSettlementResponse> Preview(Guid groupId, SettlementMode? mode, CancellationToken ct)
    {
        var row = await ActiveRows(db).AsNoTracking().SingleAsync(g => g.Id == groupId, ct);
        var group = ActiveGroup(row, mode);
        var calculation = await Calculate(group, ct);
        var preview = Preview(group, row, calculation);
        return new(preview.Mode, preview.Currency, preview.IncludedEventIds, preview.Transfers,
            preview.Note, preview.PreviewVersion, group.Members,
            [.. group.Events.Select(e => new IncludedEventSummary(e.Id, e.Title, e.Date, e.Total))],
            GroupAccess.Revision(row), calculation.Obligations, calculation.Evidence);
    }

    private static string PreviewVersion(Group group, GroupRow row) =>
        $"{group.Id}:{group.Mode}:{Explainer.AlgorithmVersion}:{GroupAccess.Revision(row)}";

    private static SettlementResponse Preview(Group group, GroupRow row, SettlementCalculation calculation)
    {
        var note = group.Mode == SettlementMode.Direct && group.Events.Any(e => e.Payments.Count > 1)
            ? "With several payers, a fixed matching order determines who pays whom. Other matches can be equally fair."
            : null;
        return new(group.Mode.ToString(), group.Currency.ToString(), [.. group.Events.Select(e => e.Id)],
            calculation.Transfers, note, PreviewVersion(group, row));
    }

    public async Task<LiveExplanationResponse?> ExplainCurrent(Guid groupId, Guid memberId, SettlementMode? mode, CancellationToken ct)
    {
        var row = await ActiveRows(db).AsNoTracking().SingleAsync(g => g.Id == groupId, ct);
        var group = ActiveGroup(row, mode);
        if (!group.Members.Any(m => m.Id == memberId)) return null;
        var calculation = await Calculate(group, ct);
        var explanation = Explain(calculation, memberId);
        var evidence = calculation.EvidenceFor(memberId);
        var obligationIds = evidence.SelectMany(c => c.Legs).Select(l => l.ObligationId)
            .OfType<Guid>().ToHashSet();
        return new(explanation.Member, explanation.Events, explanation.Balance, explanation.Transfers,
            GroupAccess.Revision(row), [.. calculation.Obligations.Where(o => obligationIds.Contains(o.Id))], evidence);
    }

    private static ExplanationResponse Explain(SettlementCalculation calculation, Guid memberId)
    {
        var result = Explainer.Explain(calculation, memberId);
        decimal running = 0;
        var lines = result.Events.Select(e => new ExplanationLine(e.EventId, e.Title, e.Date,
            e.Paid, e.Share, e.Net, e.Items, running += e.Net)).ToArray();
        return new(result.Member, lines, result.Balance,
            [.. result.Transfers.Select(t => new ExplainedTransferResponse(t.Transfer, t.Note, t.TransferId))]);
    }

    // The group endpoint filter holds the group lock until the version increment commits.
    public async Task<SettlementSnapshot?> Finalise(Guid groupId, Guid userId, FinaliseRequest request, CancellationToken ct)
    {
        var row = await ActiveRows(db).SingleAsync(g => g.Id == groupId, ct);
        if (row.CreatorUserId != userId) return null;
        var mode = request.Mode switch
        {
            "Direct" => SettlementMode.Direct,
            "Simplified" => SettlementMode.Simplified,
            _ => throw new DomainException("Mode must be Simplified or Direct.")
        };
        var group = ActiveGroup(row, mode);
        if (PreviewVersion(group, row) != request.PreviewVersion || group.Events.Count == 0)
            throw new ConflictException("The preview has changed or contains no events. Refresh the preview.");

        var calculation = await Calculate(group, ct);
        var preview = Preview(group, row, calculation);
        var snapshot = new SettlementSnapshot(2, DateTimeOffset.UtcNow, preview, group.Events,
            [.. group.Members.Select(m => Explain(calculation, m.Id))], calculation.Obligations, calculation.Evidence);
        row.LatestSettlement = JsonSerializer.Serialize(snapshot, SnapshotJson);
        row.SettledAt = snapshot.SettledAt;
        foreach (var e in row.Events) e.IsAccountedFor = true;
        await db.SaveChangesAsync(ct);
        return snapshot;
    }

    public async Task<SettlementSnapshot?> Latest(Guid groupId, CancellationToken ct) =>
        ReadSnapshot(await db.Groups.Where(g => g.Id == groupId).Select(g => g.LatestSettlement).SingleAsync(ct));

    private static SettlementSnapshot? ReadSnapshot(string? json) =>
        json is null ? null : JsonSerializer.Deserialize<SettlementSnapshot>(json, SnapshotJson);

    internal static HashSet<Guid> SnapshotMembers(string? latestSettlement) =>
        ReadSnapshot(latestSettlement)?.Explanations.Select(e => e.Member.Id).ToHashSet() ?? [];
}
