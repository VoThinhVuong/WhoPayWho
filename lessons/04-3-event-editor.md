# Entering an event and choosing payers

An event has two independent sets of people. A payer supplies money and a participant receives a share. For example, Linh can buy lunch for Bao and Chi and skip lunch herself. She needs a payment row and no participant row. Both lists use the group's membership IDs, including IDs for members who haven't claimed an account.

[EventEditorPage](../frontend/src/features/events/EventEditorPage.tsx) initializes React Hook Form once per editor using [initialForm](../frontend/src/features/events/eventMapper.ts). A new form starts with the device's calendar date, the current membership as payer and every known member selected. A background query can supply a newly added person to the controls. The form keeps the earlier selection until someone actively changes it.

## From unfinished text to a payment

[EventBasics](../frontend/src/features/events/components/EventBasics.tsx) keeps the magnitude separate from the Cost or Refund choice. A change from an itemized cost to a refund switches the split to Equal. The refund mapper applies signs when it builds the request. The amount field stays positive.

[PayerEditor](../frontend/src/features/events/components/PayerEditor.tsx) derives the single payment from the total through the mapper. Adding a second payer exposes both amount fields. Each list of choices keeps its own selected ID and filters out every other payer's ID. Removing the second-to-last row returns to single-payer mode.

For a $10.23 cost, enter $6.94 and $1.00. The outstanding amount is 1023 − 694 − 100 = 229 cents. Assigning the remainder to the second payer replaces that person's entry with 100 + 229 = 329 cents. An unfinished amount such as `1.` blocks the assignment until it can be parsed. The editor allows empty rows during entry, while the schema requires positive payments before it requests a preview.

## What .NET receives

ASP.NET Core binds a JSON calendar date to `DateOnly` and each payment to a typed record. The server's `decimal` represents these amounts in base ten. A browser can use JavaScript safe integers for intermediate cent sums and send decimal strings. A Go handler could use a custom date parser and scaled `int64` amounts. Python's `datetime.date` and `Decimal` can represent the same fields. Parsing from decimal text avoids introducing a binary floating-point approximation before validation.

## Verify

From `frontend`, run `pnpm test src/features/events/components/PayerEditor.test.tsx src/features/events/components/SplitEditor.test.tsx`. Check that an excluded payer is valid, the remaining payment is $3.29, and switching to a refund changes the labels in Vietnamese. In two sessions, add a group member while the editor is open and refresh the editor's data. The new name should be available and unchecked.
