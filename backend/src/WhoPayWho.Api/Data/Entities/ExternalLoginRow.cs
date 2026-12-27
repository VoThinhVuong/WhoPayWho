namespace WhoPayWho.Api.Data.Entities;

public class ExternalLoginRow
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public UserRow User { get; set; } = null!;
    public string Issuer { get; set; } = null!;
    public string Subject { get; set; } = null!;
    public string? Email { get; set; }
}
