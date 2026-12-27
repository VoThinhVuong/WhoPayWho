namespace WhoPayWho.Core.Tests;

internal static class Fixture
{
    public static Guid Key(int value) => new(value, 0, 0, new byte[8]);
    public static readonly Guid A = Key(1), B = Key(2), C = Key(3), D = Key(4), E = Key(5);

    public static IReadOnlyList<Member> Members { get; } =
        [new(A, "A"), new(B, "B"), new(C, "C"), new(D, "D"), new(E, "E")];

    public static Event Ev(decimal total, Payment[] payments, Participant[] participants, SplitMethod split = SplitMethod.Equal, int id = 1) =>
        new(Key(id), "Event", new DateOnly(2026, 12, 17), total, split, payments, participants);

    public static Participant[] Equal(params Guid[] ids) => [.. ids.Select(id => new Participant(id))];

    // A pays the whole bill.
    public static Event Itemized(decimal total, decimal subtotal, Item[] items, params Guid[] sharers) =>
        new(Key(1), "Dinner", new DateOnly(2026, 12, 17), total, SplitMethod.Itemized, [new(A, total)], Equal(sharers),
            new Itemization(subtotal, items));

    public static Group GroupOf(params Event[] events) => new(Key(1), "Trip", Members, events);

    // Lunch: A pays 60 for A, B, C. Taxi: D pays 30 for C, D, E.
    public static Group TwoEvents() => GroupOf(
        Ev(60, [new(A, 60)], Equal(A, B, C), id: 1),
        Ev(30, [new(D, 30)], Equal(C, D, E), id: 2));

    public static void AssertClearsBalances(Group group, IReadOnlyList<Transfer> transfers)
    {
        var balances = BalanceCalculator.Balances(group).ToDictionary();
        foreach (var t in transfers)
        {
            Assert.True(t.Amount > 0);
            balances[t.FromId] += t.Amount;
            balances[t.ToId] -= t.Amount;
        }
        Assert.All(balances.Values, b => Assert.Equal(0m, b));
    }
}
