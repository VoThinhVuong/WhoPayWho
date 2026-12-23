# Copilot Instructions: Who Pay Who

A .NET 10 API and CLI for settling shared expenses after an outing. Users record who paid for each event and who shared it. The app shows balances, suggests who pays whom, and explains each person's amount so results are checkable.

[docs/plan.md](../docs/plan.md) is the source of truth for scope, data model, validation, algorithms, commands and test cases. Follow it. See [architecture](../docs/architecture.md) for the accepted web direction and current scope.

## Layout and commands

```
backend/WhoPayWho.slnx
  backend/src/WhoPayWho.Core/              models, validation and algorithms, no I/O
  backend/src/WhoPayWho.Cli/               commands and JSON storage (data.json)
  backend/src/WhoPayWho.Api/               HTTP API, EF Core and migrations (PostgreSQL)
  backend/tests/WhoPayWho.Core.Tests/      xUnit
  backend/tests/WhoPayWho.Api.Tests/       xUnit, needs Docker
```

- Build: `dotnet build backend/WhoPayWho.slnx`
- Test: `dotnet test backend/WhoPayWho.slnx`
- Single test: `dotnet test backend/WhoPayWho.slnx --filter "FullyQualifiedName~ShareCalculatorTests.Rounding"`
- Run: `dotnet run --project backend/src/WhoPayWho.Cli -- <command>`. Data is read from and written to `data.json` in the current directory (git-ignored).
- Dev database: `docker compose up -d db`, then from backend/ `dotnet tool restore` and `dotnet ef database update --project src/WhoPayWho.Api`.
- New migration from backend/: `dotnet ef migrations add <Name> --project src/WhoPayWho.Api --output-dir Data/Migrations`. Read the generated SQL before committing.

## Git messages

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).

- Subject: `type(scope): summary`. Imperative mood, lowercase, no trailing period, at most 72 characters.
- Types: `feat`, `fix`, `test`, `refactor`, `docs`, `build`, `chore`.
- Scopes, optional: `core`, `cli`, `tests`, `docs`.
- Body, optional: after a blank line, wrapped at 72 characters. Say why, not what.
- One logical change per commit. Each commit builds and passes tests.

## Domain rules

- **Settlement:** two modes. `Simplified` (default) uses greedy matching of largest debtor to largest creditor, ties broken by lowest member ID. `Direct` runs the same matching per event, adds up by pair, and nets opposite directions. Both implement `ISettler`.
- **Splits:** `Itemized` (personal items plus an equal part of the rest, the usual way to enter a restaurant bill), `Equal`, `Exact`, `Percentage` and `Proportional`, over any subset of group members. A participant's share can be covered by another member (`CoveredBy`).
- **Money correctness:**
  - Never use floating point for money. Use `decimal` for stored amounts and whole cents (`long`, `Int128` for intermediate products) for calculation.
  - Split with integer weights and the largest-remainder method. Leftover cents go to the largest remainders, ties to the lowest member ID, so a split always adds back up to the total.
  - **Invariant:** balances sum to exactly zero, and applying all transfers clears every balance. Tests must assert both, including uneven splits, refunds and rounding edge cases.
- **Explainability:** for any member, the app lists each event with paid, share and net. When a simplified transfer has no matching direct debt, it adds the payer or recipient note from the plan.
- Balances, shares and transfers are calculated, never stored.

## Architecture notes

- Core is pure. No file access, console I/O or JSON in Core, so every algorithm is unit-tested without the CLI.
- Validation lives in Core and runs before an event is saved. The CLI only parses input and prints results.
- Interactive prompts (`event add`) build an input object and hand it to Core. Keep prompt code thin.
- Records hold `IReadOnlyList<T>`. Tests compare fields, not whole records, because records compare lists by reference.
