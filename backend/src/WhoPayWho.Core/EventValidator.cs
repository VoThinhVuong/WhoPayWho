namespace WhoPayWho.Core;

public sealed record EventValidationIssue(string Code, string Field, string Message,
    Guid? MemberId = null, int? ItemIndex = null);

public static class EventValidator
{
    // Keep the CLI's text API while letting HTTP clients translate issues by code.
    public static IReadOnlyList<string> Validate(IReadOnlyList<Member> members, Event e, Currency currency = Currency.USD) =>
        [.. ValidateInputs(members, e, currency).Select(issue => issue.Message)];

    public static IReadOnlyList<EventValidationIssue> ValidateInputs(IReadOnlyList<Member> members, Event e, Currency currency, int? sourcePlaces = null)
    {
        var errors = new List<EventValidationIssue>();
        var places = sourcePlaces ?? currency.DecimalPlaces();
        void CheckAmount(decimal value, string label, string path, Guid? member = null, int? index = null)
        {
            if (decimal.Round(value, places) != value)
                errors.Add(new("currency_precision", path,
                    places == 0 ? $"{label} must be whole VND." : $"{label} has more than {places} decimal places.", member, index));
        }

        var names = members.ToDictionary(m => m.Id, m => m.Name);
        string Name(Guid id) => names.GetValueOrDefault(id) ?? $"member {id}";
        var sign = Math.Sign(e.Total);
        if (string.IsNullOrWhiteSpace(e.Title)) errors.Add(new("required", "title", "Title is required."));
        if (e.Total == 0) errors.Add(new("nonzero_total", "total", "Total must not be zero."));
        CheckAmount(e.Total, "Total", "total");
        if (e.OriginalTotal is decimal original)
        {
            CheckAmount(original, "Original total", "originalTotal");
            if (original <= 0 || sign < 0)
                errors.Add(new("subtotal", "originalTotal", "Original total must be positive and applies only to expenses."));
            if (e.Itemization is { } bill && bill.Subtotal != original)
                errors.Add(new("subtotal", "originalTotal", "Original total must match the itemized subtotal."));
            if (e.Split == SplitMethod.Proportional && e.Participants.Sum(p => p.Value) != original)
                errors.Add(new("subtotal_sum", "participants", "Subtotals must add up to the original total."));
        }

        if (e.Payments.Count == 0) errors.Add(new("required", "payments", "At least one payer is required."));
        var payers = new HashSet<Guid>();
        foreach (var (index, payment) in e.Payments.Index())
        {
            var id = payment.MemberId;
            var path = $"payments[{index}]";
            if (!names.ContainsKey(id))
                errors.Add(new("unknown_member", $"{path}.memberId", $"Payer {Name(id)} is not a group member.", id));
            if (!payers.Add(id))
                errors.Add(new("duplicate_payer", $"{path}.memberId", "A payer is listed more than once.", id));
            CheckAmount(payment.Amount, $"Payment by {Name(id)}", $"{path}.amount", id);
            if (Math.Sign(payment.Amount) != sign)
                errors.Add(new("payment_sign", $"{path}.amount", $"Payment by {Name(id)} must have the same sign as the total.", id));
        }
        if (e.Payments.Sum(p => p.Amount) != e.Total)
            errors.Add(new("payment_sum", "payments", "Payments do not add up to the total."));

        if (e.Participants.Count == 0 && e.Split != SplitMethod.Itemized)
            errors.Add(new("required", "participants", "At least one participant is required."));
        var participants = new HashSet<Guid>();
        var covered = e.Participants.Where(p => p.CoveredBy is not null).Select(p => p.MemberId).ToHashSet();
        foreach (var (index, p) in e.Participants.Index())
        {
            var id = p.MemberId;
            var path = $"participants[{index}]";
            if (!names.ContainsKey(id))
                errors.Add(new("unknown_member", $"{path}.memberId", $"Participant {Name(id)} is not a group member.", id));
            if (!participants.Add(id))
                errors.Add(new("duplicate_participant", $"{path}.memberId", "A participant is listed more than once.", id));
            if (e.Split != SplitMethod.Percentage)
                CheckAmount(p.Value, $"Value for {Name(id)}", $"{path}.value", id);
            else if (!HasTwoDecimals(p.Value))
                errors.Add(new("percentage_precision", $"{path}.value", $"Percentage for {Name(id)} has more than 2 decimal places.", id));

            switch (e.Split)
            {
                case SplitMethod.Equal when p.Value != 0:
                    errors.Add(new("unexpected_value", $"{path}.value", "Equal split takes no values.", id));
                    break;
                case SplitMethod.Itemized when p.Value != 0:
                    errors.Add(new("unexpected_value", $"{path}.value", "People sharing the rest take no values.", id));
                    break;
                case SplitMethod.Exact when Math.Sign(p.Value) == -sign:
                    errors.Add(new("exact_sign", $"{path}.value", "Exact amounts must have the same sign as the total.", id));
                    break;
                case SplitMethod.Percentage when p.Value < 0:
                    errors.Add(new("negative_value", $"{path}.value", "Percentages must be zero or more.", id));
                    break;
                case SplitMethod.Proportional when p.Value < 0:
                    errors.Add(new("negative_value", $"{path}.value", "Subtotals must be zero or more.", id));
                    break;
            }

            if (p.CoveredBy is not Guid by) continue;
            if (!names.ContainsKey(by))
                errors.Add(new("unknown_member", $"{path}.coveredBy", $"Covering member {Name(by)} is not a group member.", by));
            if (by == id)
                errors.Add(new("self_cover", $"{path}.coveredBy", $"Participant {Name(id)} cannot cover themselves.", id));
            else if (covered.Contains(by))
                errors.Add(new("cover_chain", $"{path}.coveredBy", $"Member {Name(by)} covers someone but is covered too.", id));
        }

        switch (e.Split)
        {
            case SplitMethod.Exact when e.Participants.Sum(p => p.Value) != e.Total:
                errors.Add(new("exact_sum", "participants", "Exact amounts do not add up to the total."));
                break;
            case SplitMethod.Percentage when e.Participants.Sum(p => p.Value) != 100:
                errors.Add(new("percentage_sum", "participants", "Percentages do not add up to 100."));
                break;
            case SplitMethod.Proportional when e.Participants.Sum(p => p.Value) <= 0:
                errors.Add(new("proportional_sum", "participants", "Subtotals must add up to more than zero."));
                break;
            case SplitMethod.Itemized:
                ValidateItemization(e, names, CheckAmount, errors);
                break;
        }
        if (e.Split != SplitMethod.Itemized && e.Itemization is not null)
            errors.Add(new("unexpected_items", "itemization", "Only an itemized split has items."));
        return errors;
    }

    private static void ValidateItemization(Event e, Dictionary<Guid, string> names,
        Action<decimal, string, string, Guid?, int?> checkAmount, List<EventValidationIssue> errors)
    {
        if (e.Itemization is not { } it)
        {
            errors.Add(new("required", "itemization", "An itemized split needs the bill before charges and the personal items."));
            return;
        }
        if (e.Total < 0) errors.Add(new("itemized_refund", "split", "A refund cannot be itemized."));
        if (it.Subtotal <= 0)
            errors.Add(new("positive_amount", "itemization.subtotal", "The bill before charges must be more than zero."));
        checkAmount(it.Subtotal, "The bill before charges", "itemization.subtotal", null, null);
        foreach (var (index, item) in it.Items.Index())
        {
            var id = item.MemberId;
            var path = $"itemization.items[{index}]";
            if (!names.TryGetValue(id, out var name))
            {
                name = $"member {id}";
                errors.Add(new("unknown_member", $"{path}.memberId", $"Item owner {name} is not a group member.", id, index));
            }
            if (item.Amount <= 0)
                errors.Add(new("positive_amount", $"{path}.amount", $"Item for {name} must be more than zero.", id, index));
            checkAmount(item.Amount, $"Item for {name}", $"{path}.amount", id, index);
        }
        var shared = it.Subtotal - it.Items.Sum(i => i.Amount);
        if (shared < 0)
            errors.Add(new("items_exceed_subtotal", "itemization.items", "Personal items add up to more than the bill before charges."));
        if (shared > 0 && e.Participants.Count == 0)
            errors.Add(new("remainder_participants", "participants", "Someone must share the rest of the bill."));
    }

    public static bool HasTwoDecimals(decimal value) => decimal.Round(value, 2) == value;
}
