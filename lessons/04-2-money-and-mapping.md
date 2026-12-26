# 4.2 Money fields and event requests

## Preserve what the member typed

Follow a USD entry from `frontend/src/shared/MoneyInput.tsx` to `eventSchema.ts` and `eventMapper.ts` in the events feature. While typing, a person can stop at `1500.`. The editor retains that string. The parser returns null, so neither the preview nor Save can use a partial figure. Typing the next digit makes `1500.5` valid. On blur the field displays `$1,500.50`.

For USD, validate comma groups before removing them, pad cents on the right and join digits to get 150050. For VND, periods separate groups of three whole đồng. Grouping depends on the currency even when the interface language changes. A percentage always gets two fractional places. Integer sums allow an exact comparison such as 10 cents plus 20 cents equals 30 cents. The parser bounds USD cents conservatively so formatting as a JS number still distinguishes cents.

## Follow the data across the API

React Hook Form keeps the strings. Zod checks the active split, membership IDs and cross-field sums. The mapper emits decimal strings allowed by the generated OpenAPI contract. For an equal split the mapper sends zero values. It omits inactive itemization and assigns the whole total to a single payer.

ASP.NET Core's web JSON settings allow quoted numbers for decimal properties. System.Text.Json binds the request to a C# record. A .NET decimal represents these base-ten values exactly within its supported range. The API also enforces the precision of PostgreSQL numeric(18,2). DateOnly represents a calendar date, so the browser builds it from local date parts. Converting local midnight to UTC first can move an event to yesterday.

## Compare implementations

Go can use an int64 for cents and a custom JSON decoder for decimal strings. JavaScript Number uses binary floating point, so multiplying a parsed decimal by 100 and truncating can lose a cent. Python's Decimal accepts the original text directly. Across implementations, validate the currency scale before conversion and keep the final rounding in Core.

## Verify

From frontend run `pnpm exec vitest run src/features/events/eventMapper.test.ts`. Paste `1.500.000 ₫` into a VND event. Try `1,500.50` in USD, then append a third decimal digit. Check that the preview disappears until the amount is valid again. Change the split to Percentage in VND and enter 33.33 and 66.67 for two selected members.
