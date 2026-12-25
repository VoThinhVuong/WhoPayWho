using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Events;

public sealed class EventService(AppDbContext db) : IEventService
{
    private Task<GroupRow?> LoadGroup(int groupId, CancellationToken ct) =>
        db.Groups.Include(g => g.Memberships).SingleOrDefaultAsync(g => g.Id == groupId, ct);

    public async Task<EventPreviewResponse?> Preview(int groupId, CreateEventRequest request, CancellationToken ct)
    {
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var e = Validate(group, request);
        var payments = e.Payments.ToDictionary(p => p.MemberId, p => p.Amount);
        var shares = ShareCalculator.Shares(e, group.Currency);
        return new([.. group.Memberships.OrderBy(m => m.Id).Select(m =>
        {
            var paid = payments.GetValueOrDefault(m.Id);
            var share = shares.GetValueOrDefault(m.Id);
            return new EventPreviewMember(m.Id, paid, share, paid - share);
        })]);
    }

    public async Task<EventResponse?> Create(int groupId, CreateEventRequest request, CancellationToken ct)
    {
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var e = Validate(group, request);
        var row = new EventRow { GroupId = groupId, Title = e.Title };
        Apply(group, row, e);
        db.Events.Add(row);
        await db.SaveChangesAsync(ct);
        return Response(row);
    }

    public async Task<EventResponse?> Replace(int groupId, int id, CreateEventRequest request, CancellationToken ct)
    {
        var row = await Editable(groupId, id, ct);
        if (row is null) return null;
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var e = Validate(group, request);

        // The group write filter holds the group lock and transaction across all four writes.
        // Remove old inputs before reusing their (event, membership) keys.
        await db.EventPayments.Where(p => p.EventId == id).ExecuteDeleteAsync(ct);
        await db.EventParticipants.Where(p => p.EventId == id).ExecuteDeleteAsync(ct);
        await db.EventItems.Where(i => i.EventId == id).ExecuteDeleteAsync(ct);
        Apply(group, row, e);
        await db.SaveChangesAsync(ct);
        return Response(row);
    }

    public async Task<EventResponse?> SetAccounting(int groupId, int id, bool isAccountedFor, CancellationToken ct)
    {
        var row = await Events(groupId).AsTracking().SingleOrDefaultAsync(e => e.Id == id, ct);
        if (row is null) return null;
        if (row.IsAccountedFor == isAccountedFor) return Response(row);
        row.IsAccountedFor = isAccountedFor;
        await db.SaveChangesAsync(ct);
        return Response(row);
    }

    private static Event Validate(GroupRow group, CreateEventRequest request)
    {
        if (request.Date == default) throw new DomainException("Date is required.");
        if (request.Payments is null || request.Payments.Any(p => p is null) ||
            request.Participants is null || request.Participants.Any(p => p is null))
            throw new DomainException("Payments and participants must be arrays of objects.");
        if (request.Itemization is { } bill &&
            (bill.Items is null || bill.Items.Any(i => i is null || i.Label is null)))
            throw new DomainException("Itemization requires an array of items with non-null labels.");

        var e = new Event(0, request.Title, request.Date, request.Total, request.Split,
            request.Payments, request.Participants, request.Itemization);
        // PostgreSQL numeric(18,2) allows 16 digits before the decimal point.
        static bool TooLarge(decimal value) => Math.Abs(value) >= 10_000_000_000_000_000m;
        if (TooLarge(e.Total) || e.Payments.Any(p => TooLarge(p.Amount)) ||
            e.Participants.Any(p => TooLarge(p.Value)) ||
            e.Itemization is { } it && (TooLarge(it.Subtotal) || it.Items.Any(i => TooLarge(i.Amount))))
            throw new DomainException("Amounts must have at most 16 digits before the decimal point.");
        var errors = EventValidator.Validate(group.Memberships.Select(m => new Member(m.Id, m.Name)).ToList(), e, group.Currency);
        if (errors.Count > 0) throw new DomainException(errors);
        return e;
    }

    private static void Apply(GroupRow group, EventRow row, Event e)
    {
        row.Title = e.Title;
        row.Date = e.Date;
        row.Total = e.Total;
        row.Split = e.Split;
        row.Subtotal = e.Itemization?.Subtotal;
        row.Payments = [.. e.Payments.Select(p => new EventPaymentRow { MembershipId = p.MemberId, Amount = p.Amount })];
        row.Participants = [.. e.Participants.Select(p => new EventParticipantRow
            { MembershipId = p.MemberId, Value = p.Value, CoveredById = p.CoveredBy })];
        row.Items = [.. (e.Itemization?.Items ?? []).Select(i => new EventItemRow
            { MembershipId = i.MemberId, Amount = i.Amount, Label = i.Label })];

        var now = DateTimeOffset.UtcNow;
        group.CurrencyLockedAt ??= now;
        var used = e.Payments.Select(p => p.MemberId).ToHashSet();
        foreach (var p in e.Participants)
        {
            used.Add(p.MemberId);
            if (p.CoveredBy is int cover) used.Add(cover);
        }
        foreach (var item in row.Items) used.Add(item.MembershipId);
        foreach (var member in group.Memberships.Where(m => used.Contains(m.Id)))
            member.FirstFinancialUseAt ??= now;
    }

    private IQueryable<EventRow> Events(int groupId) => db.Events.AsNoTracking()
        .Where(e => e.GroupId == groupId).AsSplitQuery()
        .Include(e => e.Payments).Include(e => e.Participants).Include(e => e.Items);

    public async Task<List<EventResponse>?> List(int groupId, CancellationToken ct)
    {
        if (!await db.Groups.AnyAsync(g => g.Id == groupId, ct)) return null;
        var rows = await Events(groupId).OrderBy(e => e.Id).ToListAsync(ct);
        return rows.ConvertAll(Response);
    }

    public async Task<EventResponse?> Get(int groupId, int id, CancellationToken ct) =>
        await Events(groupId).SingleOrDefaultAsync(e => e.Id == id, ct) is { } row ? Response(row) : null;

    private async Task<EventRow?> Editable(int groupId, int id, CancellationToken ct)
    {
        var row = await db.Events.SingleOrDefaultAsync(e => e.GroupId == groupId && e.Id == id, ct);
        if (row is { IsAccountedFor: true })
            throw new ConflictException("The creator must uncheck this event before it can be changed.");
        return row;
    }

    public async Task<bool> Remove(int groupId, int id, CancellationToken ct)
    {
        var row = await Editable(groupId, id, ct);
        if (row is null) return false;
        db.Events.Remove(row);
        await db.SaveChangesAsync(ct);
        return true;
    }

    private static EventResponse Response(EventRow row)
    {
        var e = row.ToEvent();
        return new(e.Id, e.Title, e.Date, e.Total, e.Split, e.Payments, e.Participants, e.Itemization, row.IsAccountedFor);
    }
}

internal static class EventMapping
{
    public static Event ToEvent(this EventRow row) => new(row.Id, row.Title, row.Date, row.Total, row.Split,
        [.. row.Payments.OrderBy(p => p.MembershipId).Select(p => new Payment(p.MembershipId, p.Amount))],
        [.. row.Participants.OrderBy(p => p.MembershipId).Select(p => new Participant(p.MembershipId, p.Value, p.CoveredById))],
        row.Subtotal is decimal subtotal ? new Itemization(subtotal,
            [.. row.Items.OrderBy(i => i.Id).Select(i => new Item(i.MembershipId, i.Amount, i.Label))]) : null);
}
