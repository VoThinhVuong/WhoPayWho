namespace WhoPayWho.Core;

// Root of the stored data. Every operation returns a new Book and throws DomainException on invalid input.
public record Book(IReadOnlyList<Group> Groups)
{
    public static Book Empty { get; } = new([]);

    public Group FindGroup(string name) =>
        Groups.FirstOrDefault(g => SameName(g.Name, name)) ?? throw new DomainException($"No group named '{name}'.");

    public static Member FindMember(Group group, string name) =>
        group.Members.FirstOrDefault(m => SameName(m.Name, name))
        ?? throw new DomainException($"No member named '{name}' in group '{group.Name}'.");

    public Book CreateGroup(string name)
    {
        name = RequireName(name);
        if (Groups.Any(g => SameName(g.Name, name))) throw new DomainException($"A group named '{name}' already exists.");
        var id = Groups.Count == 0 ? 1 : Groups.Max(g => g.Id) + 1;
        return new([.. Groups, new Group(id, name, [], [])]);
    }

    public Book AddMember(string groupName, string name)
    {
        name = RequireName(name);
        var group = FindGroup(groupName);
        if (group.Members.Any(m => SameName(m.Name, name)))
            throw new DomainException($"A member named '{name}' already exists in '{group.Name}'.");
        GroupCapacity.Validate(group.Members.Count + 1);
        var id = group.Members.Count == 0 ? 1 : group.Members.Max(m => m.Id) + 1;
        return Replace(group with { Members = [.. group.Members, new Member(id, name)] });
    }

    // The event's Id is ignored and assigned here.
    public Book AddEvent(string groupName, Event e)
    {
        var group = FindGroup(groupName);
        var errors = EventValidator.Validate(group.Members, e, group.Currency);
        if (errors.Count > 0) throw new DomainException(errors);
        var id = group.Events.Count == 0 ? 1 : group.Events.Max(x => x.Id) + 1;
        return Replace(group with { Events = [.. group.Events, e with { Id = id }] });
    }

    public Book RemoveEvent(string groupName, int eventId)
    {
        var group = FindGroup(groupName);
        if (group.Events.All(e => e.Id != eventId)) throw new DomainException($"No event {eventId} in '{group.Name}'.");
        return Replace(group with { Events = [.. group.Events.Where(e => e.Id != eventId)] });
    }

    public Book SetMode(string groupName, SettlementMode mode) => Replace(FindGroup(groupName) with { Mode = mode });

    private Book Replace(Group group) => new([.. Groups.Select(g => g.Id == group.Id ? group : g)]);

    public static string RequireName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? throw new DomainException("Name is required.") : name.Trim();

    private static bool SameName(string a, string b) => string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);
}
