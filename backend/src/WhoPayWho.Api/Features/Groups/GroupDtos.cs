namespace WhoPayWho.Api.Features.Groups;

/// <summary>Name of a new group or member.</summary>
public sealed record CreateNameRequest(string? Name);

/// <summary>An outing and its settlement mode.</summary>
public sealed record GroupResponse(int Id, string Name, string Mode, bool IsCreator, int MyMembershipId, string? Currency, bool RequiresReconciliation);

/// <summary>A member identified by membership ID, not user ID.</summary>
public sealed record MemberResponse(int Id, string Name);

public sealed record CreateGroupRequest(string? Name, string Currency = "VND");
public sealed record UpdateGroupRequest(string? Name = null, string? Currency = null);
