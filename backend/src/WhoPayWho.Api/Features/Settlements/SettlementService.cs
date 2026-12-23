using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Settlements;

public sealed class SettlementService(AppDbContext db) : ISettlementService
{
    public async Task<Group?> Load(int groupId, SettlementMode? mode, CancellationToken ct)
    {
        if (mode.HasValue && !Enum.IsDefined(mode.Value))
            throw new DomainException("Mode must be Simplified or Direct.");
        var row = await db.Groups.AsNoTracking().AsSplitQuery()
            .Include(g => g.Memberships).Include(g => g.Settlements)
            .Include(g => g.Events).ThenInclude(e => e.Payments)
            .Include(g => g.Events).ThenInclude(e => e.Participants)
            .Include(g => g.Events).ThenInclude(e => e.Items)
            .SingleOrDefaultAsync(g => g.Id == groupId, ct);
        if (row is null) return null;
        return new Group(row.Id, row.Name,
            [.. row.Memberships.OrderBy(m => m.Id).Select(m => new Member(m.Id, m.Name))],
            [.. row.Events.OrderBy(e => e.Id).Select(e => e.ToEvent())], mode ?? row.Mode)
        {
            Repayments = [.. row.Settlements.OrderBy(s => s.Id).Select(ToRepayment)]
        };
    }

    public async Task<Repayment?> Record(int groupId, CreateRepaymentRequest request, CancellationToken ct)
    {
        var members = await db.Groups.Where(g => g.Id == groupId)
            .Select(g => g.Memberships.Select(m => new Member(m.Id, m.Name)).ToList())
            .SingleOrDefaultAsync(ct);
        if (members is null) return null;
        var payment = new Repayment(0, request.FromId, request.ToId, request.Amount, request.Date);
        payment.Validate(members);
        if (payment.Amount >= 10_000_000_000_000_000m)
            throw new DomainException("Amounts must have at most 16 digits before the decimal point.");
        var row = new SettlementRow
        {
            GroupId = groupId, FromMembershipId = payment.FromId, ToMembershipId = payment.ToId,
            Amount = payment.Amount, Date = payment.Date
        };
        db.Settlements.Add(row);
        await db.SaveChangesAsync(ct);
        return ToRepayment(row);
    }

    public async Task<Repayment?> GetRepayment(int groupId, int id, CancellationToken ct) =>
        await db.Settlements.AsNoTracking().SingleOrDefaultAsync(s => s.GroupId == groupId && s.Id == id, ct)
            is { } row ? ToRepayment(row) : null;

    private static Repayment ToRepayment(SettlementRow row) =>
        new(row.Id, row.FromMembershipId, row.ToMembershipId, row.Amount, row.Date);
}
