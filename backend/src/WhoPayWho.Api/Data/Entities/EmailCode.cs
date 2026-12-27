namespace WhoPayWho.Api.Data.Entities;

public class EmailCode
{
    public Guid Id { get; set; }
    public required string Digest { get; set; }
    public required string Email { get; set; }
    public Guid? ResetStamp { get; set; }
    public DateTime ExpiresAt { get; set; }
}
