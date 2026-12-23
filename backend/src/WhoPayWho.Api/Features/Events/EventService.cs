using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Events;

public sealed class EventService(AppDbContext db) : IEventService
{
    public async Task<EventResponse?> Create(int groupId, CreateEventRequest request, CancellationToken ct)
    {
        var members = await db.Groups.Where(g => g.Id == groupId)
            .Select(g => g.Memberships.Select(m => new Member(m.Id, m.Name)).ToList())
            .SingleOrDefaultAsync(ct);
        if (members is null) return null;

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
        var errors = EventValidator.Validate(members, e);
        if (errors.Count > 0) throw new DomainException(errors);

        var row = new EventRow
        {
            GroupId = groupId, Title = e.Title, Date = e.Date, Total = e.Total, Split = e.Split,
            Subtotal = e.Itemization?.Subtotal,
            Payments = [.. e.Payments.Select(p => new EventPaymentRow { MembershipId = p.MemberId, Amount = p.Amount })],
            Participants = [.. e.Participants.Select(p => new EventParticipantRow
                { MembershipId = p.MemberId, Value = p.Value, CoveredById = p.CoveredBy })],
            Items = [.. (e.Itemization?.Items ?? []).Select(i => new EventItemRow
                { MembershipId = i.MemberId, Amount = i.Amount, Label = i.Label })],
        };
        db.Events.Add(row);
        await db.SaveChangesAsync(ct);
        return Response(row);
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

    public async Task<bool> Remove(int groupId, int id, CancellationToken ct) =>
        await db.Events.Where(e => e.GroupId == groupId && e.Id == id).ExecuteDeleteAsync(ct) == 1;

    private static EventResponse Response(EventRow row)
    {
        var e = row.ToEvent();
        return new(e.Id, e.Title, e.Date, e.Total, e.Split, e.Payments, e.Participants, e.Itemization);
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
