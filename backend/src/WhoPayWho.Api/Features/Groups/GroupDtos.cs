namespace WhoPayWho.Api.Features.Groups;

/// <summary>Name of a new group or member.</summary>
public sealed record CreateNameRequest(string? Name);

/// <summary>An outing and its settlement mode.</summary>
public sealed record GroupResponse(int Id, string Name, string Mode, bool IsCreator, int MyMembershipId, string? Currency, bool RequiresReconciliation, bool CurrencyLocked);

/// <summary>A member identified by membership ID, not user ID.</summary>
public sealed record MemberResponse(int Id, string Name, bool IsPlaceholder, bool IsCreator, bool CanRename, bool CanRemove);

public sealed record CreateGroupRequest(string? Name, string Currency = "VND", string[]? MemberNames = null);
public sealed record UpdateGroupRequest(string? Name = null, string? Currency = null);

public sealed record AddMembersRequest(string[] Names);
public sealed record DeletionPreview(int GroupId, string Name, int MemberCount, int EventCount, int InvitationCount,
    bool HasSnapshot, int LegacyRepaymentCount, string ReviewVersion);
public sealed record DeleteGroupRequest(string ConfirmationName, string ReviewVersion);
