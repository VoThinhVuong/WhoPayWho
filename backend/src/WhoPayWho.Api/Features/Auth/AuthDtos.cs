using System.ComponentModel.DataAnnotations;

namespace WhoPayWho.Api.Features.Auth;

// Both Razor Pages and the JSON endpoints validate these same rules.
public sealed class Credentials
{
    [Required, RegularExpression("[A-Za-z0-9_]{3,32}",
        ErrorMessage = "Use 3–32 letters (A–Z), digits or underscores.")]
    public string Username { get; set; } = "";
    public string? Email { get; set; }
    public string? Code { get; set; }

    [Required, StringLength(128, MinimumLength = 15)]
    public string Password { get; set; } = "";
}

public sealed record AccountResponse(Guid Id, string Name, string Kind = "Registered", bool NeedsEmail = false);
public sealed record CsrfResponse(string Token);
