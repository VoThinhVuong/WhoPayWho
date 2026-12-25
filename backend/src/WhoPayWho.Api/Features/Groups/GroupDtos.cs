namespace WhoPayWho.Api.Features.Groups;

/// <summary>Name of a new group or member.</summary>
public sealed record CreateNameRequest(string? Name);

/// <summary>An outing and its settlement mode.</summary>
public sealed record GroupResponse(int Id, string Name, string Mode, bool IsCreator = false);

/// <summary>A member identified by membership ID, not user ID.</summary>
public sealed record MemberResponse(int Id, string Name);
