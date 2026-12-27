namespace WhoPayWho.Api.Data.Entities;

// A user in a group. Its Id is the member ID that Core uses, including to break ties.
public class MembershipRow
{
    public Guid Id { get; set; }
    public Guid GroupId { get; set; }
    public Guid UserId { get; set; }
    public UserRow User { get; set; } = null!;
    public required string Name { get; set; }
    public DateTimeOffset? FirstFinancialUseAt { get; set; }
}
