namespace WhoPayWho.Api.Data.Entities;

public class UserRow
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public string Kind { get; set; } = "Placeholder";
    // Guests added to a group have no login.
    public string? Login { get; set; }
    public string? PasswordHash { get; set; }
}
