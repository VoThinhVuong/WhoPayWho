using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;
using WhoPayWho.Core;
using WhoPayWho.Api.Features.Groups;

namespace WhoPayWho.Api.Features.Events;

public sealed class EventService(AppDbContext db) : IEventService
{
    private Task<GroupRow?> LoadGroup(Guid groupId, CancellationToken ct) =>
        db.Groups.Include(g => g.Memberships).SingleOrDefaultAsync(g => g.Id == groupId, ct);

    public async Task<EventPreviewResponse?> Preview(Guid groupId, CreateEventRequest request, CancellationToken ct)
    {
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var saved = request.EditingId is Guid id
            ? await db.Events.SingleOrDefaultAsync(e => e.GroupId == groupId && e.Id == id, ct) : null;
        return new(Breakdown(group, Validate(group, request, saved)));
    }

    private static IReadOnlyList<EventPreviewMember> Breakdown(GroupRow group, Event e)
    {
        var payments = e.Payments.ToDictionary(p => p.MemberId, p => p.Amount);
        var shares = ShareCalculator.Shares(e, group.Currency);
        return [.. group.Memberships.OrderBy(m => m.Id).Select(m =>
        {
            var paid = payments.GetValueOrDefault(m.Id);
            var share = shares.GetValueOrDefault(m.Id);
            return new EventPreviewMember(m.Id, paid, share, paid - share);
        })];
    }

    public async Task<EventResponse?> Create(Guid groupId, CreateEventRequest request, CancellationToken ct)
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

    public async Task<EventResponse?> Replace(Guid groupId, Guid id, CreateEventRequest request, CancellationToken ct)
    {
        var row = await Editable(groupId, id, ct);
        if (row is null) return null;
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var e = Validate(group, request, row);

        // The group write filter holds the group lock and transaction across all four writes.
        // Remove old inputs before reusing their (event, membership) keys.
        await db.EventPayments.Where(p => p.EventId == id).ExecuteDeleteAsync(ct);
        await db.EventParticipants.Where(p => p.EventId == id).ExecuteDeleteAsync(ct);
        await db.EventItems.Where(i => i.EventId == id).ExecuteDeleteAsync(ct);
        Apply(group, row, e);
        await db.SaveChangesAsync(ct);
        return Response(row);
    }

    public async Task<EventResponse?> SetAccounting(Guid groupId, Guid id, bool isAccountedFor, CancellationToken ct)
    {
        var row = await Events(groupId).AsTracking().SingleOrDefaultAsync(e => e.Id == id, ct);
        if (row is null) return null;
        if (row.IsAccountedFor == isAccountedFor) return Response(row);
        row.IsAccountedFor = isAccountedFor;
        await db.SaveChangesAsync(ct);
        return Response(row);
    }

    private static Event Validate(GroupRow group, CreateEventRequest request, EventRow? saved = null)
    {
        static EventValidationException Invalid(string code, string path, string message,
            Guid? member = null, int? index = null) => new([new(code, path, message, member, index)]);

        // Guard against numeric(18,2) overflow before Core sums any inputs.
        static void CheckSize(decimal value, string path, Guid? member = null, int? index = null)
        {
            if (Math.Abs(value) >= 10_000_000_000_000_000m)
                throw Invalid("amount_limit", path, "Amounts must have at most 16 digits before the decimal point.", member, index);
        }

        if (request.Date == default) throw Invalid("required", "date", "Date is required.");
        CheckSize(request.Total, "total");
        if (request.OriginalTotal is decimal original) CheckSize(original, "originalTotal");
        if (request.Payments is null) throw Invalid("invalid_array", "payments", "Payments must be an array.");
        foreach (var (index, p) in request.Payments.Index())
        {
            if (p is null) throw Invalid("invalid_array", $"payments[{index}]", "Payment must be an object.");
            CheckSize(p.Amount, $"payments[{index}].amount", p.MemberId);
        }
        if (request.Participants is null) throw Invalid("invalid_array", "participants", "Participants must be an array.");
        foreach (var (index, p) in request.Participants.Index())
        {
            if (p is null) throw Invalid("invalid_array", $"participants[{index}]", "Participant must be an object.");
            CheckSize(p.Value, $"participants[{index}].value", p.MemberId);
        }
        if (request.Itemization is { } bill)
        {
            CheckSize(bill.Subtotal, "itemization.subtotal");
            if (bill.Items is null) throw Invalid("invalid_array", "itemization.items", "Items must be an array.");
            foreach (var (index, item) in bill.Items.Index())
            {
                var path = $"itemization.items[{index}]";
                if (item is null) throw Invalid("invalid_array", path, "Item must be an object.", index: index);
                if (item.Label is null) throw Invalid("required", $"{path}.label", "Item label cannot be null.", item.MemberId, index);
                CheckSize(item.Amount, $"{path}.amount", item.MemberId, index);
            }
        }

        var e = new Event(default, request.Title, request.Date, request.Total, request.Split,
            request.Payments, request.Participants, request.Itemization, request.OriginalTotal);
        var members = group.Memberships.Select(m => new Member(m.Id, m.Name)).ToList();
        var previous = saved?.Conversion()?.Rate;
        if (previous != null && request.Rate == null)
            throw new ConflictException("Keep the saved currency when editing this event.", "rate_changed");
        if (request.Rate is { } rate)
        {
            var expected = previous ?? CurrencyEndpoints.Read(group.ExchangeRates)?.SingleOrDefault(r => r.Code == rate.Code);
            if (group.Currency != Currency.VND || expected != rate)
                throw new ConflictException("Exchange rate changed. Review the current rate.", "rate_changed");
            var sourceErrors = EventValidator.ValidateInputs(members, e, group.Currency, rate.DecimalPlaces);
            if (sourceErrors.Count > 0) throw new EventValidationException(sourceErrors);
            e = CurrencyConversion.ToVnd(e, rate);
            CheckSize(e.Total, "total");
            if (e.OriginalTotal is decimal converted) CheckSize(converted, "originalTotal");
            if (e.Itemization is { } convertedBill) CheckSize(convertedBill.Subtotal, "itemization.subtotal");
            foreach (var p in e.Participants) CheckSize(p.Value, "participants");
        }
        var errors = EventValidator.ValidateInputs(members, e, group.Currency);
        if (errors.Count > 0) throw new EventValidationException(errors);
        return e;
    }

    private static void Apply(GroupRow group, EventRow row, Event e)
    {
        row.Title = e.Title;
        row.Date = e.Date;
        row.Total = e.Total;
        row.CurrencyConversion = e.Conversion == null ? null : JsonSerializer.Serialize(e.Conversion);
        row.Split = e.Split;
        row.Subtotal = e.Itemization?.Subtotal ?? e.OriginalTotal;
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
            if (p.CoveredBy is Guid cover) used.Add(cover);
        }
        foreach (var item in row.Items) used.Add(item.MembershipId);
        foreach (var member in group.Memberships.Where(m => used.Contains(m.Id)))
            member.FirstFinancialUseAt ??= now;
    }

    private IQueryable<EventRow> Events(Guid groupId) => db.Events.AsNoTracking()
        .Where(e => e.GroupId == groupId).AsSplitQuery()
        .Include(e => e.Payments).Include(e => e.Participants).Include(e => e.Items);

    public async Task<List<EventResponse>?> List(Guid groupId, CancellationToken ct)
    {
        if (!await db.Groups.AnyAsync(g => g.Id == groupId, ct)) return null;
        var rows = await Events(groupId).OrderBy(e => e.Id).ToListAsync(ct);
        return rows.ConvertAll(Response);
    }

    public async Task<EventDetailResponse?> Get(Guid groupId, Guid id, CancellationToken ct)
    {
        var group = await LoadGroup(groupId, ct);
        if (group is null) return null;
        var row = await Events(groupId).SingleOrDefaultAsync(e => e.Id == id, ct);
        if (row is null) return null;
        var e = row.ToEvent();
        return new(e.Id, e.Title, e.Date, e.Total, e.Split, e.Payments, e.Participants,
            e.Itemization, row.IsAccountedFor, Breakdown(group, e), GroupAccess.Revision(group), row.Subtotal, e.Conversion);
    }

    private async Task<EventRow?> Editable(Guid groupId, Guid id, CancellationToken ct)
    {
        var row = await db.Events.SingleOrDefaultAsync(e => e.GroupId == groupId && e.Id == id, ct);
        if (row is { IsAccountedFor: true })
            throw new ConflictException("The creator must uncheck this event before it can be changed.");
        return row;
    }

    public async Task<bool> Remove(Guid groupId, Guid id, CancellationToken ct)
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
        return new(e.Id, e.Title, e.Date, e.Total, e.Split, e.Payments, e.Participants, e.Itemization, row.IsAccountedFor, row.Subtotal, e.Conversion);
    }
}

internal static class EventMapping
{
    public static CurrencyConversion? Conversion(this EventRow row) => row.CurrencyConversion == null
        ? null : JsonSerializer.Deserialize<CurrencyConversion>(row.CurrencyConversion);

    public static Event ToEvent(this EventRow row) => new(row.Id, row.Title, row.Date, row.Total, row.Split,
        [.. row.Payments.OrderBy(p => p.MembershipId).Select(p => new Payment(p.MembershipId, p.Amount))],
        [.. row.Participants.OrderBy(p => p.MembershipId).Select(p => new Participant(p.MembershipId, p.Value, p.CoveredById))],
        row.Split == SplitMethod.Itemized && row.Subtotal is decimal subtotal ? new Itemization(subtotal,
            [.. row.Items.OrderBy(i => i.Id).Select(i => new Item(i.MembershipId, i.Amount, i.Label))]) : null, row.Subtotal, row.Conversion());
}
