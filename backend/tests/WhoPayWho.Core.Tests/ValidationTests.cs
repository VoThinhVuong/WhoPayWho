using static WhoPayWho.Core.Tests.Fixture;

namespace WhoPayWho.Core.Tests;

public class ValidationTests
{
    private static IReadOnlyList<string> Validate(Event e) => EventValidator.Validate(Members, e);

    public static TheoryData<string, Event> Invalid => new()
    {
        { "payer not a member", Ev(30, [new(Key(9), 30)], Equal(A)) },
        { "covering member not a member", Ev(30, [new(A, 30)], [new(A), new(B, CoveredBy: Key(9))]) },
        { "participant not a member", Ev(30, [new(A, 30)], Equal(A, Key(9))) },
        { "duplicate payer", Ev(30, [new(A, 10), new(A, 20)], Equal(A)) },
        { "duplicate participant", Ev(30, [new(A, 30)], Equal(A, A)) },
        { "no participants", Ev(30, [new(A, 30)], []) },
        { "no payers", Ev(30, [], Equal(A)) },
        { "zero total", Ev(0, [new(A, 0)], Equal(A)) },
        { "payments do not add up", Ev(30, [new(A, 20)], Equal(A)) },
        { "three decimals", Ev(30.001m, [new(A, 30.001m)], Equal(A)) },
        { "refund with positive payment", Ev(-30, [new(A, -40), new(B, 10)], Equal(A, B)) },
        { "refund with positive exact value", Ev(-30, [new(A, -30)], [new(A, -40), new(B, 10)], SplitMethod.Exact) },
        { "exact does not add up", Ev(30, [new(A, 30)], [new(A, 10), new(B, 10)], SplitMethod.Exact) },
        { "percentages do not add up", Ev(30, [new(A, 30)], [new(A, 50), new(B, 40)], SplitMethod.Percentage) },
        { "negative percentage", Ev(30, [new(A, 30)], [new(A, 110), new(B, -10)], SplitMethod.Percentage) },
        { "percentage with 3 decimals", Ev(30, [new(A, 30)], [new(A, 33.333m), new(B, 66.667m)], SplitMethod.Percentage) },
        { "negative subtotal", Ev(30, [new(A, 30)], [new(A, 10), new(B, -5)], SplitMethod.Proportional) },
        { "zero subtotals", Ev(30, [new(A, 30)], [new(A, 0), new(B, 0)], SplitMethod.Proportional) },
        { "value on equal split", Ev(30, [new(A, 30)], [new(A, 5)]) },
        { "covering themselves", Ev(30, [new(A, 30)], [new(A, CoveredBy: A)]) },
        { "covering chain", Ev(30, [new(A, 30)], [new(A), new(B, CoveredBy: C), new(C, CoveredBy: A)]) },
        { "itemized without itemization", Ev(30, [new(A, 30)], Equal(A), SplitMethod.Itemized) },
        { "itemization on other split", Ev(30, [new(A, 30)], Equal(A)) with { Itemization = new(30, []) } },
        { "items exceed subtotal", Itemized(30, 30, [new(A, 20), new(B, 20)], A) },
        { "item owner not a member", Itemized(30, 30, [new(Key(9), 10)], A) },
        { "zero item", Itemized(30, 30, [new(B, 0)], A) },
        { "shared rest with no sharers", Itemized(30, 30, [new(B, 10)]) },
        { "itemized refund", Ev(-30, [new(A, -30)], Equal(A), SplitMethod.Itemized) with { Itemization = new(30, []) } },
        { "value on itemized sharer", Itemized(30, 30, [], A) with { Participants = [new(A, 5)] } },
    };

    [Fact]
    public void Structured_errors_identify_the_offending_item_and_participant()
    {
        var bill = Itemized(30, 30, [new(A, 10), new(B, 5.5m)], C) with { Participants = [new(C, CoveredBy: C)] };
        var issues = EventValidator.ValidateInputs(Members, bill, Currency.VND);
        Assert.Contains(issues, issue => issue.Code == "self_cover" &&
            issue.Field == "participants[0].coveredBy" && issue.MemberId == C);
        Assert.Contains(issues, issue => issue.Code == "currency_precision" &&
            issue.Field == "itemization.items[1].amount" && issue.MemberId == B && issue.ItemIndex == 1);
    }

    [Theory]
    [MemberData(nameof(Invalid))]
    public void Rejects(string _, Event e) => Assert.NotEmpty(Validate(e));

    [Fact]
    public void Accepts_cover_by_non_participant_and_refund()
    {
        Assert.Empty(Validate(Ev(30, [new(A, 30)], [new(B, CoveredBy: A), new(C)])));
        Assert.Empty(Validate(Ev(-30, [new(A, -30)], Equal(A, B, C))));
        Assert.Empty(Validate(Itemized(33, 30, [new(A, 10), new(B, 20)])));
    }

    [Fact]
    public void Errors_name_members_not_ids() =>
        Assert.Contains("Participant A cannot cover themselves.", Validate(Ev(30, [new(A, 30)], [new(A, CoveredBy: A)])));

    [Fact]
    public void Book_rejects_duplicate_group_and_member_names_ignoring_case()
    {
        var book = Book.Empty.CreateGroup("Trip").AddMember("Trip", "Alice");
        Assert.Throws<DomainException>(() => book.CreateGroup("trip"));
        Assert.Throws<DomainException>(() => book.AddMember("Trip", "ALICE"));
    }

    [Fact]
    public void Book_does_not_save_invalid_event()
    {
        var book = Book.Empty.CreateGroup("Trip").AddMember("Trip", "Alice");
        Assert.Throws<DomainException>(() => book.AddEvent("Trip", Ev(30, [new(Key(9), 30)], Equal(Key(1)))));
        Assert.Empty(book.FindGroup("Trip").Events);
    }
}
