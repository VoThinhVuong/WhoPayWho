namespace WhoPayWho.Core;

public static class EventValidator
{
    public static IReadOnlyList<string> Validate(IReadOnlyList<Member> members, Event e, Currency currency = Currency.USD)
    {
        var errors = new List<string>();
        var places = currency.DecimalPlaces();
        void CheckAmount(decimal value, string field)
        {
            if (decimal.Round(value, places) != value)
                errors.Add(places == 0 ? $"{field} must be whole VND." : $"{field} has more than {places} decimal places.");
        }
        var memberIds = members.Select(m => m.Id).ToHashSet();
        string Name(int id) => members.FirstOrDefault(m => m.Id == id)?.Name ?? $"member {id}";
        var sign = Math.Sign(e.Total);

        if (string.IsNullOrWhiteSpace(e.Title)) errors.Add("Title is required.");
        if (e.Total == 0) errors.Add("Total must not be zero.");
        CheckAmount(e.Total, "Total");

        if (e.Payments.Count == 0) errors.Add("At least one payer is required.");
        foreach (var p in e.Payments)
        {
            if (!memberIds.Contains(p.MemberId)) errors.Add($"Payer {Name(p.MemberId)} is not a group member.");
            CheckAmount(p.Amount, $"Payment by {Name(p.MemberId)}");
            if (Math.Sign(p.Amount) != sign) errors.Add($"Payment by {Name(p.MemberId)} must have the same sign as the total.");
        }
        if (HasDuplicates(e.Payments.Select(p => p.MemberId))) errors.Add("A payer is listed more than once.");
        if (e.Payments.Sum(p => p.Amount) != e.Total) errors.Add("Payments do not add up to the total.");

        if (e.Participants.Count == 0 && e.Split != SplitMethod.Itemized) errors.Add("At least one participant is required.");
        foreach (var p in e.Participants)
        {
            if (!memberIds.Contains(p.MemberId)) errors.Add($"Participant {Name(p.MemberId)} is not a group member.");
            if (e.Split == SplitMethod.Percentage)
            {
                if (!HasTwoDecimals(p.Value)) errors.Add($"Percentage for {Name(p.MemberId)} has more than 2 decimal places.");
            }
            else CheckAmount(p.Value, $"Value for {Name(p.MemberId)}");
        }
        if (HasDuplicates(e.Participants.Select(p => p.MemberId))) errors.Add("A participant is listed more than once.");

        var values = e.Participants.Select(p => p.Value).ToList();
        switch (e.Split)
        {
            case SplitMethod.Equal:
                if (values.Any(v => v != 0)) errors.Add("Equal split takes no values.");
                break;
            case SplitMethod.Exact:
                if (values.Any(v => Math.Sign(v) == -sign)) errors.Add("Exact amounts must have the same sign as the total.");
                if (values.Sum() != e.Total) errors.Add("Exact amounts do not add up to the total.");
                break;
            case SplitMethod.Percentage:
                if (values.Any(v => v < 0)) errors.Add("Percentages must be zero or more.");
                if (values.Sum() != 100) errors.Add("Percentages do not add up to 100.");
                break;
            case SplitMethod.Proportional:
                if (values.Any(v => v < 0)) errors.Add("Subtotals must be zero or more.");
                if (values.Sum() <= 0) errors.Add("Subtotals must add up to more than zero.");
                break;
            case SplitMethod.Itemized:
                if (values.Any(v => v != 0)) errors.Add("People sharing the rest take no values.");
                ValidateItemization(e, memberIds, Name, CheckAmount, errors);
                break;
        }
        if (e.Split != SplitMethod.Itemized && e.Itemization is not null) errors.Add("Only an itemized split has items.");

        var covered = e.Participants.Where(p => p.CoveredBy is not null).Select(p => p.MemberId).ToHashSet();
        foreach (var p in e.Participants.Where(p => p.CoveredBy is not null))
        {
            var by = p.CoveredBy!.Value;
            if (!memberIds.Contains(by)) errors.Add($"Covering member {Name(by)} is not a group member.");
            if (by == p.MemberId) errors.Add($"Participant {Name(p.MemberId)} cannot cover themselves.");
            else if (covered.Contains(by)) errors.Add($"Member {Name(by)} covers someone but is covered too.");
        }

        return errors;
    }

    private static void ValidateItemization(Event e, HashSet<int> memberIds, Func<int, string> name,
        Action<decimal, string> checkAmount, List<string> errors)
    {
        if (e.Itemization is not { } it)
        {
            errors.Add("An itemized split needs the bill before charges and the personal items.");
            return;
        }
        if (e.Total < 0) errors.Add("A refund cannot be itemized.");
        if (it.Subtotal <= 0) errors.Add("The bill before charges must be more than zero.");
        checkAmount(it.Subtotal, "The bill before charges");
        foreach (var item in it.Items)
        {
            if (!memberIds.Contains(item.MemberId)) errors.Add($"Item owner {name(item.MemberId)} is not a group member.");
            if (item.Amount <= 0) errors.Add($"Item for {name(item.MemberId)} must be more than zero.");
            checkAmount(item.Amount, $"Item for {name(item.MemberId)}");
        }
        var shared = it.Subtotal - it.Items.Sum(i => i.Amount);
        if (shared < 0) errors.Add("Personal items add up to more than the bill before charges.");
        if (shared > 0 && e.Participants.Count == 0) errors.Add("Someone must share the rest of the bill.");
    }

    public static bool HasTwoDecimals(decimal value) => decimal.Round(value, 2) == value;

    private static bool HasDuplicates(IEnumerable<int> ids)
    {
        var seen = new HashSet<int>();
        return ids.Any(id => !seen.Add(id));
    }
}
