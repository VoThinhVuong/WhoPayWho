# 2.5 — Currency-aware event calculations

## Trace a split

Split 100 equally among members 3, 2 and 1. In VND there are 100 whole đồng to distribute. Each member gets 33 and member 1 gets the remaining đồng. In USD the same total contains 10,000 cents. Member 1 receives a share of $33.34 and the others $33.33 each. Reversing the order of participants leaves the result unchanged.

## Implementation

1. [Group](../backend/src/WhoPayWho.Core/Models.cs) carries a currency. Its `init` property works with record `with` expressions. Existing CLI files without that property retain the two-decimal USD default. The API supplies the group's own currency explicitly.
2. [EventValidator](../backend/src/WhoPayWho.Core/EventValidator.cs) checks monetary inputs against the group precision. Comparing `decimal.Round(value, places)` with the input catches invalid precision without modifying the amount. Percentages retain two decimal places in both currencies.
3. [ShareCalculator](../backend/src/WhoPayWho.Core/ShareCalculator.cs) converts the absolute total to integer units. It computes each weighted quotient and remainder, allocates leftover units by descending remainder and ascending membership ID, then restores the sign. Exact amounts bypass weighting. Covering moves the resulting share after rounding.
4. Itemized weights multiply personal items by the number of sharers before adding each person's portion of the shared amount. Even a valid amount in cents can exceed the range of `long` after multiplication. `System.Numerics.BigInteger` preserves the full product and remainder.
5. Both settlement modes and the explainer pass the group's currency through to the split. The resulting transfers must clear all balances.

## Other languages

| Language | Equivalent approach |
| --- | --- |
| Go | Parse amounts as integer units, then use `math/big.Int.QuoRem` for large products. |
| JavaScript | Parse decimal strings into scaled `BigInt` values and use integer division and remainder. Avoid converting through floating point. |
| Python | Validate with `decimal.Decimal`, then use arbitrary-precision integers and `divmod`. |

## Verification

From `backend/`, run `dotnet test tests/WhoPayWho.Core.Tests` and `dotnet build src/WhoPayWho.Cli`. [CurrencyTests](../backend/tests/WhoPayWho.Core.Tests/CurrencyTests.cs) covers all five splits, refunds, covering, multiple payers, large weights, fractional percentages and invalid VND precision. Check that shares sum to the total and both settlement modes clear every balance.
