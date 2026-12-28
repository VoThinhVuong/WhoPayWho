using WhoPayWho.Core;

namespace WhoPayWho.Api.Data.Entities;

public class EventRow
{
    public Guid Id { get; set; }
    public string? CurrencyConversion { get; set; }
    public Guid GroupId { get; set; }
    public required string Title { get; set; }
    public DateOnly Date { get; set; }
    public decimal Total { get; set; }
    public SplitMethod Split { get; set; }
    public decimal? Subtotal { get; set; }
    public List<EventPaymentRow> Payments { get; set; } = [];
    public List<EventParticipantRow> Participants { get; set; } = [];
    public List<EventItemRow> Items { get; set; } = [];
    public bool IsAccountedFor { get; set; }
}
