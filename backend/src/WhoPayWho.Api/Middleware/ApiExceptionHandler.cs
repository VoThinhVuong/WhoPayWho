using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Middleware;

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, detail, code) = exception switch
        {
            ConflictException error => (409, error.Message, error.Code),
            DomainException error => (400, error.Message, "invalid_input"),
            SettlementCalculationException => (503, "The settlement could not be calculated. Refresh to try again.", "settlement_unavailable"),
            DbUpdateException { InnerException: PostgresException
                { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_memberships_group_id_name" } }
                => (409, "That name is already taken in this group.", "duplicate_member"),
            _ => (0, "", "")
        };
        if (status == 0) return false;
        if (status == 503) logger.LogWarning(exception, "Settlement calculation failed");
        else logger.LogInformation("Request rejected: {Status} {Detail}", status, detail);
        context.Response.Headers.CacheControl = "no-store";
        var extensions = new Dictionary<string, object?> { ["code"] = code };
        if (exception is ConflictException { Indices: { } indices }) extensions["indices"] = indices;
        if (exception is EventValidationException validation) extensions["issues"] = validation.Issues;
        await TypedResults.Problem(detail: detail, statusCode: status, extensions: extensions).ExecuteAsync(context);
        return true;
    }
}
