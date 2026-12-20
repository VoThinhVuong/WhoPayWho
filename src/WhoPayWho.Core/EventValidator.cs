namespace WhoPayWho.Core;

public static class EventValidator
{
    public static IReadOnlyList<string> Validate(IReadOnlyList<Member> members, Event e)
    {
        var errors = new List<string>();
        var memberIds = members.Select(m => m.Id).ToHashSet();
        string Name(int id) => members.FirstOrDefault(m => m.Id == id)?.Name ?? $"member {id}";
        var sign = Math.Sign(e.Total);

        if (string.IsNullOrWhiteSpace(e.Title)) errors.Add("Title is required.");
        if (e.Total == 0) errors.Add("Total must not be zero.");
        if (!HasTwoDecimals(e.Total)) errors.Add("Total has more than 2 decimal places.");

        if (e.Payments.Count == 0) errors.Add("At least one payer is required.");
        foreach (var p in e.Payments)
        {
            if (!memberIds.Contains(p.MemberId)) errors.Add($"Payer {Name(p.MemberId)} is not a group member.");
            if (!HasTwoDecimals(p.Amount)) errors.Add($"Payment by {Name(p.MemberId)} has more than 2 decimal places.");
            if (Math.Sign(p.Amount) != sign) errors.Add($"Payment by {Name(p.MemberId)} must have the same sign as the total.");
        }
        if (HasDuplicates(e.Payments.Select(p => p.MemberId))) errors.Add("A payer is listed more than once.");
        if (e.Payments.Sum(p => p.Amount) != e.Total) errors.Add("Payments do not add up to the total.");

        if (e.Participants.Count == 0) errors.Add("At least one participant is required.");
        foreach (var p in e.Participants)
        {
            if (!memberIds.Contains(p.MemberId)) errors.Add($"Participant {Name(p.MemberId)} is not a group member.");
            if (!HasTwoDecimals(p.Value)) errors.Add($"Value for {Name(p.MemberId)} has more than 2 decimal places.");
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
        }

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

    public static bool HasTwoDecimals(decimal value) => decimal.Round(value, 2) == value;

    private static bool HasDuplicates(IEnumerable<int> ids)
    {
        var seen = new HashSet<int>();
        return ids.Any(id => !seen.Add(id));
    }
}
