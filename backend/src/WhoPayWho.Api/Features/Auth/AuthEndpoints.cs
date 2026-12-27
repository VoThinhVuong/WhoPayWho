using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;

namespace WhoPayWho.Api.Features.Auth;

public static class AuthEndpoints
{
    public static void MapAuth(this WebApplication app)
    {
        var auth = app.MapGroup("/api/auth").WithTags("Account");
        auth.AddEndpointFilter(async (invocation, next) =>
        {
            var context = invocation.HttpContext;
            context.Response.Headers.CacheControl = "no-store";
            if (HttpMethods.IsPost(context.Request.Method))
            {
                var csrf = context.RequestServices.GetRequiredService<IAntiforgery>();
                if (!await csrf.IsRequestValidAsync(context))
                    return TypedResults.Problem(statusCode: 400, detail: "Refresh the page and try again.");
            }
            return await next(invocation);
        });

        auth.MapPasswordUpgrade();
        auth.MapPost("/send-verification", (EmailRequest input, AppDbContext db, IAccountMail mail, CancellationToken ct) =>
            EmailVerification.Send(input, false, db, mail, ct)).RequireRateLimiting("account-mail");
        auth.MapPost("/forgot-password", (EmailRequest input, AppDbContext db, IAccountMail mail, CancellationToken ct) =>
            EmailVerification.Send(input, true, db, mail, ct)).RequireRateLimiting("account-mail");
        auth.MapPost("/reset-password", EmailVerification.Reset).RequireRateLimiting("account-mail");
        auth.MapPost("/verify-email", EmailVerification.Attach).RequireAuthorization().RequireRateLimiting("account-mail");
        auth.MapPost("/guest", GuestSessions.StartAsync)
            .Produces<AccountResponse>().ProducesProblem(400).ProducesProblem(409);

        auth.MapGet("/csrf", (HttpContext context, IAntiforgery csrf) =>
            new CsrfResponse(csrf.GetAndStoreTokens(context).RequestToken!));

        auth.MapGet("/me", async (ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
        {
            if (user.Identity?.IsAuthenticated != true ||
                !Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id))
                return Results.Problem(statusCode: 401, detail: "Sign in to continue.");
            return Results.Ok(new AccountResponse(id, user.Identity.Name!,
                user.FindFirstValue(GuestSessions.KindClaim) ?? "Registered",
                await db.Users.AnyAsync(u => u.Id == id && u.PasswordHash != null && u.Email == null, ct)));
        }).Produces<AccountResponse>().ProducesProblem(401);

        auth.MapPost("/register", (Credentials input, HttpContext context, AuthService service) =>
            AuthenticateAsync(input, context, service.RegisterAsync, 409, AuthService.UsernameTaken))
            .Produces<AccountResponse>().ProducesProblem(400).ProducesProblem(409);

        auth.MapPost("/login", (Credentials input, HttpContext context, AuthService service) =>
            AuthenticateAsync(input, context, service.LoginAsync, 401, AuthService.InvalidCredentials))
            .Produces<AccountResponse>().ProducesProblem(400).ProducesProblem(401);

        auth.MapPost("/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync();
            return TypedResults.NoContent();
        }).ProducesProblem(400);
    }

    private static async Task<IResult> AuthenticateAsync(Credentials input, HttpContext context,
        Func<Credentials, CancellationToken, Task<AccountResponse?>> authenticate,
        int failureStatus, string failureMessage)
    {
        if (context.User.HasClaim(GuestSessions.KindClaim, "Guest"))
            return Results.Problem(statusCode: 409, detail: "Secure your guest account or sign out first.");
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(input, new ValidationContext(input), errors, validateAllProperties: true))
            return Results.Problem(statusCode: 400, detail: errors[0].ErrorMessage);

        var account = await authenticate(input, context.RequestAborted);
        if (account is null) return Results.Problem(statusCode: failureStatus, detail: failureMessage);
        await AuthService.StartSessionAsync(context, account);
        return Results.Ok(account);
    }
}
