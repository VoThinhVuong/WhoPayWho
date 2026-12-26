namespace WhoPayWho.Core;

public static class GroupCapacity
{
    public const int MaximumMembers = 20;
    public const string ErrorCode = "group_member_limit";
    public const string Message = "Groups can have at most 20 members.";

    public static bool Allows(int memberCount) => memberCount <= MaximumMembers;

    internal static void Validate(int memberCount)
    {
        if (!Allows(memberCount)) throw new DomainException(Message);
    }
}
