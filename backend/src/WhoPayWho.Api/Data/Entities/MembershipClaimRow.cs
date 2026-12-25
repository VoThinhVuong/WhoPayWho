namespace WhoPayWho.Api.Data.Entities;

public class MembershipClaimRow
{
    public int Id { get; set; }
    public int MembershipId { get; set; }
    public int ExpectedUserId { get; set; }
    public string TokenHash { get; set; } = null!;
    public int IssuedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public DateTime? ConsumedAt { get; set; }
    public int? ConsumedByUserId { get; set; }
}
