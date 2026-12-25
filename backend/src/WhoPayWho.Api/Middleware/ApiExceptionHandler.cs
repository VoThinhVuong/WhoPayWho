using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using WhoPayWho.Core;

namespace WhoPayWho.Api.Middleware;

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, detail) = exception switch
        {
            ConflictException error => (409, error.Message),
            DomainException error => (400, error.Message),
            DbUpdateException { InnerException: PostgresException
                { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_groups_name" } }
                => (409, "A group with that name already exists."),
            DbUpdateException { InnerException: PostgresException
                { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_memberships_group_id_name" } }
                => (409, "That name is already taken in this group."),
            _ => (0, "")
        };
        if (status == 0) return false;
        logger.LogInformation("Request rejected: {Status} {Detail}", status, detail);
        await TypedResults.Problem(detail: detail, statusCode: status).ExecuteAsync(context);
        return true;
    }
}
