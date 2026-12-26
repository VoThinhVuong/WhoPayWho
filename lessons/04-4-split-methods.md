# Four ways to split an event

## Keep membership separate from amounts

[ParticipantPicker](../frontend/src/features/events/components/ParticipantPicker.tsx) reads the current roster and checks each membership ID against the editor's selected IDs. The two collections have different lifetimes. A new member appears on refresh while the selection stays as entered. Select all explicitly replaces it with the current roster. Removing a check leaves the payer list alone.

[SplitMethodPicker](../frontend/src/features/events/components/SplitMethodPicker.tsx) clears method-specific values when changing methods. Carrying a value of 50 from an exact split to a percentage split could silently turn 50 đồng into half the bill. [SplitValues](../frontend/src/features/events/components/SplitValues.tsx) totals only selected entries and shows the remaining amount or excess. Proportional splits show the combined subtotals, which can differ from the final total.

## Follow 100 đồng through Core

The C# `Participant` record has a decimal `Value`. Its unit depends on the `SplitMethod` enum. In [ShareCalculator](../backend/src/WhoPayWho.Core/ShareCalculator.cs), exact amounts go straight into a dictionary keyed by membership ID. Other methods build integer weights using a switch expression.

| Method | Values for three people | Interpretation |
| --- | --- | --- |
| Equal | 0, 0, 0 | Each weight is one |
| Exact | 40, 35, 25 | The shares already sum to 100 đồng |
| Percentage | 33.34, 33.33, 33.33 | Weights are 3334, 3333, 3333 hundredths of a percent |
| Proportional | 300, 200, 500 | Weights preserve a ratio of 3 to 2 to 5 |

For equal weights, integer division gives 33 to each person and leaves one đồng. Core sorts the remainders descending and resolves ties by ascending membership ID. The smallest ID receives 34 even if the user picked that person last. With 100 USD the same algorithm uses 10,000 cents and gives 33.34, 33.33 and 33.33 USD.

C# uses `BigInteger` for products of totals and weights. Go's `math/big.Int` operations write into a receiver, so avoid overwriting an input you need again. JavaScript's `BigInt` requires explicit conversion before combining it with a number. Python's `int` grows automatically and `divmod` gives both quotient and remainder. Using positive magnitudes for division and applying the refund sign afterward keeps rounding consistent across languages.

## Verify

From frontend run `pnpm exec vitest run src/features/events/components/SplitEditor.test.tsx`. Enter a VND percentage split with 33.33 for one person and check that 66.67% remains. Deselect a participant and verify their input leaves the sum. Switch to proportional, enter the subtotals above and compare the server preview with 30, 20 and 50 đồng.
