using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Features.Groups;

public record RateChange(ExchangeRate? Expected, ExchangeRate? Replacement);

internal static class CurrencyEndpoints
{
    internal static ExchangeRate[]? Read(string? json) =>
        json == null ? null : JsonSerializer.Deserialize<ExchangeRate[]>(json);

    internal static void MapCurrencies(this RouteGroupBuilder member)
    {
        member.MapPut("/currencies/{code}", async (Guid groupId, string code, RateChange change,
            AppDbContext db, CancellationToken ct) =>
        {
            // GroupAccess already holds a row lock and verified membership.
            var group = await db.Groups.SingleAsync(g => g.Id == groupId, ct);
            if (group.Currency != Currency.VND || (change.Expected == null && change.Replacement == null)
                || change.Replacement is { } rate && (!rate.Valid || rate.Code != code))
                throw new DomainException("Invalid exchange rate.");
            var rates = (Read(group.ExchangeRates) ?? []).ToList();
            var current = rates.SingleOrDefault(r => r.Code == code);
            if (current != change.Expected)
                throw new ConflictException("This currency changed. Review the current rate.", "rate_changed");
            if (current != null) rates.Remove(current);
            if (change.Replacement != null) rates.Add(change.Replacement);
            group.ExchangeRates = rates.Count == 0 ? null : JsonSerializer.Serialize(rates.OrderBy(r => r.Code));
            await db.SaveChangesAsync(ct);
            return TypedResults.NoContent();
        });
    }
}
