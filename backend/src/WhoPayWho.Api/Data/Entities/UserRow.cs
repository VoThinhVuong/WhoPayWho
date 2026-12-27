namespace WhoPayWho.Api.Data.Entities;

public class UserRow
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public string Kind { get; set; } = "Placeholder";
    public string? Email { get; set; }
    public Guid SecurityStamp { get; set; } = Guid.NewGuid();
    // Guests added to a group have no login.
    public string? Login { get; set; }
    public string? PasswordHash { get; set; }
}
