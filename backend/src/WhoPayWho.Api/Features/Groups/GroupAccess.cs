using System.Data;
using System.Globalization;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Data.Entities;

namespace WhoPayWho.Api.Features.Groups;

// Only group metadata and deletion may be used before legacy financial data has been reviewed.
internal sealed class AllowPendingReview;

internal static class GroupAccess
{
    internal static string Revision(GroupRow group) => group.CalculationVersion.ToString(CultureInfo.InvariantCulture);

    internal static Task<GroupRow?> Lock(AppDbContext db, Guid id, CancellationToken ct) =>
        db.Groups.FromSql($"SELECT * FROM groups WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(ct);

    internal static async ValueTask<object?> Invoke(EndpointFilterInvocationContext invocation, EndpointFilterDelegate next)
    {
        var http = invocation.HttpContext;
        var db = http.RequestServices.GetRequiredService<AppDbContext>();
        var userId = Guid.Parse(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var id = Guid.Parse(http.Request.RouteValues["groupId"]!.ToString()!);
        var ct = http.RequestAborted;
        var read = HttpMethods.IsGet(http.Request.Method);
        // Split queries need a stable view. Writers lock the group before reading membership or inputs.
        await using var tx = await db.Database.BeginTransactionAsync(
            read ? IsolationLevel.RepeatableRead : IsolationLevel.ReadCommitted, ct);
        var group = read ? null : await Lock(db, id, ct);
        var access = await db.Groups.Where(g => g.Id == id && g.Memberships.Any(m => m.UserId == userId))
            .Select(g => new { g.RequiresReconciliation }).SingleOrDefaultAsync(ct);
        if (access == null) return Results.NotFound();
        if (access.RequiresReconciliation && http.GetEndpoint()?.Metadata.GetMetadata<AllowPendingReview>() == null)
            throw new ConflictException("Review legacy currency and opening events with the group owner first.", "reconciliation_required");

        var changed = false;
        void OnSaved(object? sender, SavedChangesEventArgs args) => changed |= args.EntitiesSavedCount > 0;
        db.SavedChanges += OnSaved;
        object? result;
        try { result = await next(invocation); }
        finally { db.SavedChanges -= OnSaved; }
        var status = result is INestedHttpResult nested ? nested.Result : result;
        if (status is IStatusCodeHttpResult { StatusCode: >= 400 }) return result;
        if (changed && group != null && db.Entry(group).State != EntityState.Detached)
        {
            group.CalculationVersion++;
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return result;
    }
}
