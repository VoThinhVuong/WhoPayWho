using System.Globalization;
using WhoPayWho.Cli;
using WhoPayWho.Core;

const string DataFile = "data.json";
const string Usage = """
    Usage:
      group create <name>
      member add <group> <name>
      event add <group>
      event list <group>
      event remove <group> <eventId>
      balances <group>
      settle <group>
      explain <group> <member>
      mode <group> simplified|direct
    """;

CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;

try
{
    var book = Storage.Load(DataFile);
    var changed = args switch
    {
        ["group", "create", var name] => book.CreateGroup(name),
        ["member", "add", var g, var name] => book.AddMember(g, name),
        ["event", "add", var g] => book.AddEvent(g, EventPrompt.Ask(book.FindGroup(g), Console.In, Console.Out)),
        ["event", "remove", var g, var id] => book.RemoveEvent(g, Guid.Parse(id)),
        ["mode", var g, var mode] => book.SetMode(g, EventPrompt.ParseName<SettlementMode>(mode)),
        ["event", "list", var g] => Show(() => ListEvents(book.FindGroup(g))),
        ["balances", var g] => Show(() => ShowBalances(book.FindGroup(g))),
        ["settle", var g] => Show(() => ShowSettlement(book.FindGroup(g))),
        ["explain", var g, var name] => Show(() => ShowExplanation(book.FindGroup(g), name)),
        _ => throw new FormatException(Usage),
    };
    if (changed is not null)
    {
        Storage.Save(DataFile, changed);
        Console.WriteLine("Saved.");
    }
    return 0;
}
catch (Exception ex) when (ex is DomainException or SettlementCalculationException or FormatException or ArgumentException)
{
    Console.Error.WriteLine(ex.Message);
    return 1;
}

static Book? Show(Action print)
{
    print();
    return null;
}

static string Name(Group g, Guid id) => g.Members.Single(m => m.Id == id).Name;

static string Signed(decimal amount) => amount.ToString("+0.00;-0.00;0.00");

static void ListEvents(Group g)
{
    foreach (var e in g.Events)
    {
        var payers = string.Join(", ", e.Payments.Select(p => $"{Name(g, p.MemberId)} {p.Amount:0.00}"));
        Console.WriteLine($"{e.Id,3}  {e.Date:yyyy-MM-dd}  {e.Title}  {e.Total:0.00}  {e.Split}  paid by {payers}");
    }
}

static void ShowBalances(Group g)
{
    foreach (var (id, balance) in BalanceCalculator.Balances(g))
        Console.WriteLine($"{Name(g, id),-15} {Signed(balance),10}");
}

static void ShowSettlement(Group g)
{
    var transfers = Explainer.SettlerFor(g.Mode).Settle(g);
    if (transfers.Count == 0) Console.WriteLine("Everyone is settled.");
    foreach (var t in transfers)
        Console.WriteLine($"{Name(g, t.FromId)} pays {Name(g, t.ToId)} {t.Amount:0.00}");
    if (g.Mode == SettlementMode.Direct && g.Events.Any(e => e.Payments.Count > 1))
        Console.WriteLine("Note: when an event has several payers, who owes which payer follows a fixed order. Other splits between payers are equally fair.");
}

static void ShowExplanation(Group g, string memberName)
{
    var member = Book.FindMember(g, memberName);
    var calculation = Explainer.Calculate(g);
    var x = Explainer.Explain(calculation, member.Id);
    Console.WriteLine($"{x.Member.Name} ({g.Mode})");
    Console.WriteLine($"{"Event",-25} {"Paid",10} {"Share",10} {"Net",10}");
    foreach (var l in x.Events)
    {
        Console.WriteLine($"{$"{l.EventId} {l.Title}",-25} {l.Paid,10:0.00} {l.Share,10:0.00} {Signed(l.Net),10}");
        foreach (var i in l.Items)
            Console.WriteLine($"    {(i.Label == "" ? "item" : i.Label)} {i.Amount:0.00}");
    }
    Console.WriteLine($"{"Balance",-25} {"",10} {"",10} {Signed(x.Balance),10}");
    Console.WriteLine();
    if (x.Transfers.Count == 0) Console.WriteLine("No payments needed.");
    foreach (var t in x.Transfers)
        Console.WriteLine($"{Name(g, t.Transfer.FromId)} pays {Name(g, t.Transfer.ToId)} {t.Transfer.Amount:0.00}");

    var titles = g.Events.ToDictionary(e => e.Id, e => e.Title);
    foreach (var cycle in calculation.EvidenceFor(member.Id))
    {
        var description = cycle.Kind switch
        {
            EvidenceKind.Cancellation => "Obligations that cancel",
            EvidenceKind.Direct => "Direct portion",
            EvidenceKind.Chain => "Payment through a chain of obligations",
            _ => "Exchange of payments"
        };
        Console.WriteLine($"  {description} ({cycle.Amount:0.00})");
        foreach (var leg in cycle.Legs)
        {
            if (leg.ObligationId is Guid id)
            {
                var source = calculation.Obligations.Single(o => o.Id == id);
                if (source.EventId is Guid eventId)
                    Console.WriteLine($"    {Name(g, leg.FromId)} owes {Name(g, leg.ToId)} for {titles[eventId]}");
                else
                    Console.WriteLine($"    {Name(g, leg.ToId)} already paid {Name(g, leg.FromId)} (repayment {source.RepaymentId})");
            }
            else
                Console.WriteLine($"    {Name(g, leg.ToId)} pays {Name(g, leg.FromId)}");
        }
    }
}
