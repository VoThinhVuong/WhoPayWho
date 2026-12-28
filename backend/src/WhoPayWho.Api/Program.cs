using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using WhoPayWho.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using WhoPayWho.Api.Data;
using WhoPayWho.Api.Features.Auth;
using WhoPayWho.Api.Features.Events;
using WhoPayWho.Api.Features.Groups;
using WhoPayWho.Api.Features.Settlements;
using WhoPayWho.Api.Middleware;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();
builder.Services.AddRazorPages();
builder.Services.AddAntiforgery(options => options.HeaderName = "X-CSRF-TOKEN");
builder.Services.AddScoped<AuthService>();
builder.Services.AddSingleton<SmtpAccountMail>();
builder.Services.AddSingleton<IAccountMail>(sp => sp.GetRequiredService<SmtpAccountMail>());
builder.Services.AddHostedService(sp => sp.GetRequiredService<SmtpAccountMail>());
builder.Services.AddRateLimiter(options => options.AddPolicy("account-mail", context =>
    System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
        _ => new() { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) })));
builder.Services.AddScoped<IPasswordHasher<UserRow>, PasswordHasher<UserRow>>();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.UseGuestSessions();
        options.LoginPath = "/";
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.ExpireTimeSpan = TimeSpan.FromHours(8);
    });
builder.Services.AddGoogleSignIn(builder.Configuration);
builder.Services.AddClaimServices();
builder.Services.AddAuthorization();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = false);
builder.Services.AddScoped<IGroupService, GroupService>();
builder.Services.AddScoped<IEventService, EventService>();
builder.Services.AddScoped<ISettlementService, SettlementService>();
builder.Services.AddSingleton<SettlementCalculator>(_ => WhoPayWho.Core.Explainer.Calculate);
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(
    new System.Text.Json.Serialization.JsonStringEnumConverter<WhoPayWho.Core.SettlementMode>(allowIntegerValues: false)));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(
    new System.Text.Json.Serialization.JsonStringEnumConverter<WhoPayWho.Core.SplitMethod>(allowIntegerValues: false)));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(
    new System.Text.Json.Serialization.JsonStringEnumConverter<WhoPayWho.Core.EvidenceKind>(allowIntegerValues: false)));
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(PostgresConnection.Resolve(builder.Configuration, args is ["--migrate"])));
var app = builder.Build();

// Explicit one-shot process. Regular web replicas never migrate on startup.
if (args is ["--migrate"])
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    return;
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapRazorPages();
app.MapAuth();
app.MapGoogleSignIn();
app.MapGet("/health", () => Results.Ok()).ExcludeFromDescription();
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapGroups();
app.MapClaims();

app.Run();

public partial class Program { }
