namespace WhoPayWho.Api.Data.Entities;

// A user in a group. Its Id is the member ID that Core uses, including to break ties.
public class MembershipRow
{
    public int Id { get; set; }
    public int GroupId { get; set; }
    public int UserId { get; set; }
    public UserRow User { get; set; } = null!;
    public required string Name { get; set; }
    public DateTimeOffset? FirstFinancialUseAt { get; set; }
}
