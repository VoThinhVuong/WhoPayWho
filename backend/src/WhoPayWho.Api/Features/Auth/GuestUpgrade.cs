using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;

namespace WhoPayWho.Api.Features.Auth;

internal static class GuestUpgrade
{
    // Both upgrade flows update the account first, then revoke within the same transaction.
    // If logout won the race, the caller must roll back instead of completing the upgrade.
    internal static async Task<bool> RevokeSessionsAsync(AppDbContext db, Guid id, string hash, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var active = db.GuestSessions.Where(s => s.UserId == id && s.RevokedAt == null);
        var current = active.Where(s => s.TokenHash == hash && s.ExpiresAt > now);
        if (await current.ExecuteUpdateAsync(set => set.SetProperty(s => s.RevokedAt, now), ct) != 1)
            return false;
        await active.ExecuteUpdateAsync(set => set.SetProperty(s => s.RevokedAt, now), ct);
        return true;
    }
}
