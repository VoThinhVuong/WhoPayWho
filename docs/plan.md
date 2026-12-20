# Who Pay Who: CLI implementation plan

## Goal

A .NET 10 console app that records group events, calculates balances and suggests who pays whom, with an explanation for each payment.

## Scope

**In:** groups, members, events (payers, participants, split), balances, simplified payments (default), explanations, direct debts (optional).

**Later:** recording repayments, confirmation, mode locking, disputes, permissions, audit log, database, API, sign-in, currencies, exact subset search.

## Solution layout

```
WhoPayWho.slnx
  src/WhoPayWho.Core/              models and algorithms, no I/O
  src/WhoPayWho.Cli/               commands and JSON storage
  tests/WhoPayWho.Core.Tests/      xUnit
```

## Data model

```
public enum SplitMethod { Equal, Exact, Percentage, Proportional }
public enum SettlementMode { Simplified, Direct }

public record Member(int Id, string Name);

public record Payment(int MemberId, decimal Amount);

// Value: unused (Equal), amount (Exact), percent (Percentage), pre-charge subtotal (Proportional)
public record Participant(int MemberId, decimal Value = 0, int? CoveredBy = null);

public record Event(
    int Id,
    string Title,
    DateOnly Date,
    decimal Total,
    SplitMethod Split,
    IReadOnlyList<Payment> Payments,
    IReadOnlyList<Participant> Participants);

public record Group(
    int Id,
    string Name,
    IReadOnlyList<Member> Members,
    IReadOnlyList<Event> Events,
    SettlementMode Mode = SettlementMode.Simplified);

public record Transfer(int FromId, int ToId, decimal Amount);
```

Balances, shares and transfers are calculated, never stored.

Records compare lists by reference, so tests compare fields, not whole `Event` or `Group` values.

## Validation

All validation lives in Core and runs before an event is saved.

**Names**

- Group names are unique.
- Member names are unique within a group, ignoring case. Commands look up groups and members by name.

**Amounts**

- Amounts, `Exact` values, `Percentage` values and `Proportional` subtotals have at most 2 decimal places.
- `Total` is not zero.
- A refund is an event with a negative total. Every payment and every `Exact` value has the same sign as `Total`.

**Payers**

- At least one payer. Every payer is a group member.
- No duplicate payers.
- Payments add up to `Total`.

**Participants**

- At least one participant, no duplicates, and every ID is a group member.
- `Equal` values are 0.
- `Exact` values add up to `Total`.
- `Percentage` values are zero or more and add up to 100.
- `Proportional` values are zero or more, with a sum above zero.

**Covering**

- `CoveredBy` is a group member. It need not be a participant, so someone can treat without joining.
- A participant can't cover themselves.
- No chains. If B is covered by A, A must not be covered by anyone.

## Algorithms

### 1. Split (`ShareCalculator`)

1. Convert the total to whole cents (`long`). Work on the absolute value and restore the sign at the end.
2. For `Exact`, use the entered amounts.
3. Otherwise set integer weights: 1 each (`Equal`), the percentage × 100, or the subtotal in cents (`Proportional`).
4. Give each person `floor(total × weight / sum of weights)`. Compute the share and the remainder (`total × weight % sum of weights`) in `Int128` so large totals can't overflow and remainders compare exactly.
5. Hand out leftover cents one at a time to the largest remainders. Break ties by lowest member ID.
6. If `CoveredBy` is set, move that share to the covering member. Validation rules out chains, so one pass is enough.

`Proportional` handles tax, service charge and discounts: enter the final total and each person's pre-charge subtotal.

A participant with weight 0 never receives a leftover cent. There are always more non-zero remainders than leftover cents.

### 2. Balances (`BalanceCalculator`)

`balance = total paid − total share`, across all events. Positive means the person is owed. All balances must sum to zero.

### 3. Simplified payments (`GreedySettler`)

1. Split members into creditors and debtors, ignoring zero balances.
2. Take the largest debtor and the largest creditor (ties: lowest ID).
3. Transfer the smaller of the two amounts.
4. Update both and repeat until all are zero.

At most n − 1 transfers, where n is the number of non-zero balances. Both settlers implement `ISettler`, so an exact version can be added later.

### 4. Direct debts (`DirectSettler`)

1. For each event, calculate each person's paid − share.
2. Run the greedy matching on that event alone.
3. Add up the results by pair of people.
4. Net opposite directions (A owes B 20, B owes A 5 → A pays B 15).

Reusing the greedy matching per event handles several payers without rounding mismatches.

With several payers, who owes which payer comes from the greedy tie order. This is a convention, not the only valid answer. Say so in the `settle` output for direct mode.

### 5. Explanation (`Explainer`)

For a member, list each event with paid, share and net.

For each simplified transfer that involves the member, check whether the direct debts contain a payment from the same payer to the same recipient. If they don't, add a note:

- Member is the payer:
  > You may be paying someone who didn't pay for you. This reduces the number of transfers. Your total stays the same.
- Member is the recipient:
  > You may receive money from someone you didn't pay for. This reduces the number of transfers. Your total stays the same.

"Your total stays the same" holds because in both modes each person's net transfers equal minus their balance.

## CLI commands

```
group create <name>
member add <group> <name>
event add <group>          (interactive prompts)
event list <group>
event remove <group> <eventId>
balances <group>
settle <group>
explain <group> <member>
mode <group> simplified|direct
```

Save everything to one `data.json` with `System.Text.Json`. To edit an event in this version, remove it and add it again.

## Build order

Each step is done when its tests pass.

1. Solution, models and validation.
2. `ShareCalculator`, starting with 100.00 split three ways.
3. `BalanceCalculator`.
4. `GreedySettler`.
5. JSON storage and CLI commands.
6. `Explainer` with `DirectSettler`, which it depends on.
7. `mode` command.

## Test cases

Case | Input | Expected

Rounding | 100 split equally, 3 people | 33.34, 33.33, 33.33

Fractional percent | 10.00 split 33.33%, 33.33%, 33.34% | 3.33, 3.33, 3.34

Equal | A pays 90 for A, B, C | A +60, B −30, C −30

Two payers | 120: A pays 80, B pays 40; split A, B, C | A +40, B 0, C −40

Charges | A pays 107.91; subtotals A 35, B 35, C 20 | shares 41.97, 41.96, 23.98

Treat | Same, with A covering B | shares A 83.93, B 0, C 23.98

Refund | −30 split equally, received by A | A −20, B +10, C +10

Two events, simplified | Lunch: A pays 60 for A, B, C. Taxi: D pays 30 for C, D, E | C→A 30, B→D 20, E→A 10

Two events, direct | Same | B→A 20, C→A 20, C→D 10, E→D 10

Explain payer | Two events, member B | payer note on B→D

Explain recipient | Two events, member A | recipient note on E→A, no note on C→A

Validation rejects each of these:

- Payer or `CoveredBy` that isn't a group member
- Duplicate payer
- Zero total
- Refund with a positive payment or a positive `Exact` value
- Negative percentage
- Percentage with 3 decimal places
- Participant covering themselves
- Covering chain
- Duplicate member name in a group, or duplicate group name

Also test that balances sum to zero and that applying all transfers clears every balance.
