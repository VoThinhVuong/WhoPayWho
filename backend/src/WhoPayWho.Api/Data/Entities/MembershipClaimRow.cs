namespace WhoPayWho.Api.Data.Entities;

public class MembershipClaimRow
{
    public Guid Id { get; set; }
    public Guid MembershipId { get; set; }
    public Guid ExpectedUserId { get; set; }
    public string TokenHash { get; set; } = null!;
    public Guid IssuedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public DateTime? ConsumedAt { get; set; }
    public Guid? ConsumedByUserId { get; set; }
}
