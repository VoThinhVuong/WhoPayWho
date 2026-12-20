namespace WhoPayWho.Core.Tests;

internal static class Fixture
{
    public const int A = 1, B = 2, C = 3, D = 4, E = 5;

    public static IReadOnlyList<Member> Members { get; } =
        [new(A, "A"), new(B, "B"), new(C, "C"), new(D, "D"), new(E, "E")];

    public static Event Ev(decimal total, Payment[] payments, Participant[] participants, SplitMethod split = SplitMethod.Equal, int id = 1) =>
        new(id, "Event", new DateOnly(2026, 12, 17), total, split, payments, participants);

    public static Participant[] Equal(params int[] ids) => [.. ids.Select(id => new Participant(id))];

    // A pays the whole bill.
    public static Event Itemized(decimal total, decimal subtotal, Item[] items, params int[] sharers) =>
        new(1, "Dinner", new DateOnly(2026, 12, 17), total, SplitMethod.Itemized, [new(A, total)], Equal(sharers),
            new Itemization(subtotal, items));

    public static Group GroupOf(params Event[] events) => new(1, "Trip", Members, events);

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
