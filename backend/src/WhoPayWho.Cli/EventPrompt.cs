using System.Globalization;
using WhoPayWho.Core;

namespace WhoPayWho.Cli;

// Builds an Event from interactive answers. Validation happens in Core.
public static class EventPrompt
{
    public static Event Ask(Group group, TextReader input, TextWriter output)
    {
        string Read(string question)
        {
            output.Write(question + " ");
            return input.ReadLine()?.Trim() ?? throw new FormatException("Input ended early.");
        }

        var title = Read("Title:");
        var dateText = Read("Date (yyyy-MM-dd, blank for today):");
        var date = dateText == "" ? DateOnly.FromDateTime(DateTime.Today) : DateOnly.ParseExact(dateText, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var total = Amount(Read("Total:"));

        var payers = Pairs(Read("Paid by (name, or name=amount, ...):"));
        var payments = payers.Count == 1 && payers[0].Value is null
            ? [new Payment(Book.FindMember(group, payers[0].Name).Id, total)]
            : payers.Select(p => new Payment(Book.FindMember(group, p.Name).Id, p.Value ?? throw new FormatException($"Amount missing for {p.Name}."))).ToList();

        var splitText = Read("Split (itemized, equal, exact, percentage, proportional; blank for equal):");
        var split = splitText == "" ? SplitMethod.Equal : ParseName<SplitMethod>(splitText);

        Itemization? itemization = null;
        if (split == SplitMethod.Itemized)
        {
            var subtotalText = Read("Bill before tax, service or discount (blank if same as total):");
            var items = Items(Read("Personal items (name=amount label, ...; blank for none):"))
                .Select(i => new Item(Book.FindMember(group, i.Name).Id, i.Amount, i.Label))
                .ToList();
            itemization = new Itemization(subtotalText == "" ? total : Amount(subtotalText), items);
        }

        var who = Pairs(Read(split switch
        {
            SplitMethod.Equal => "Participants (name, ...; blank for everyone):",
            SplitMethod.Itemized => "Who shares the rest (name, ...; blank for everyone):",
            _ => "Participants (name=value, ...):",
        }));
        if (who.Count == 0 && split is SplitMethod.Equal or SplitMethod.Itemized)
            who = [.. group.Members.Select(m => (m.Name, (decimal?)null))];

        var covered = CoverPairs(Read("Covered (name=coverer, ...; blank for none):"))
            .ToDictionary(c => Book.FindMember(group, c.Name).Id, c => Book.FindMember(group, c.Coverer).Id);

        var participants = who.Select(p =>
        {
            var id = Book.FindMember(group, p.Name).Id;
            return new Participant(id, p.Value ?? 0, covered.TryGetValue(id, out var by) ? by : null);
        }).ToList();

        var unknownCovered = covered.Keys.Except(participants.Select(p => p.MemberId)).ToList();
        if (unknownCovered.Count > 0) throw new FormatException("Only participants can be covered.");

        return new Event(default, title, date, total, split, payments, participants, itemization);
    }

    public static T ParseName<T>(string text) where T : struct, Enum =>
        text.All(char.IsLetter) && Enum.TryParse<T>(text, ignoreCase: true, out var value)
            ? value
            : throw new FormatException($"'{text}' is not one of: {string.Join(", ", Enum.GetNames<T>()).ToLowerInvariant()}.");

    private static decimal Amount(string text) => decimal.Parse(text, NumberStyles.Number, CultureInfo.InvariantCulture);

    private static List<(string Name, decimal? Value)> Pairs(string text) =>
        [.. Split(text).Select(part =>
        {
            var kv = part.Split('=', 2, StringSplitOptions.TrimEntries);
            return (kv[0], kv.Length == 2 ? Amount(kv[1]) : (decimal?)null);
        })];

    // "Binh=20 iced tea" → (Binh, 20, "iced tea")
    private static List<(string Name, decimal Amount, string Label)> Items(string text) =>
        [.. Split(text).Select(part =>
        {
            var kv = part.Split('=', 2, StringSplitOptions.TrimEntries);
            if (kv.Length != 2) throw new FormatException($"Expected name=amount label, got '{part}'.");
            var amountAndLabel = kv[1].Split(' ', 2, StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
            return (kv[0], Amount(amountAndLabel[0]), amountAndLabel.Length == 2 ? amountAndLabel[1] : "");
        })];

    private static List<(string Name, string Coverer)> CoverPairs(string text) =>
        [.. Split(text).Select(part =>
        {
            var kv = part.Split('=', 2, StringSplitOptions.TrimEntries);
            return kv.Length == 2 ? (kv[0], kv[1]) : throw new FormatException($"Expected name=coverer, got '{part}'.");
        })];

    private static IEnumerable<string> Split(string text) =>
        text.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
}
