# Personal items, shared remainder and coverage

## A bill with a service charge

[ItemizedEditor](../frontend/src/features/events/components/ItemizedEditor.tsx) uses React Hook Form's `useFieldArray`. Each row has a stable key, a price per person and a list of membership IDs. The item checkboxes are independent of the people sharing the remainder. Select A for a $10 juice, then select everyone except A for $5 teas. With five members the two rows consume $30 of the subtotal.

The request mapper expands the tea row into four $5 items for both preview and save. Reopening or duplicating shows four separate items because the API stores one owner per item. Matching prices and labels alone cannot identify which items were entered together.

Suppose the original subtotal is 900,000 đồng. An has a 50,000 coffee and Bình a 100,000 dessert. An, Bình and Chi share the remaining 750,000 equally. Their original shares are 300,000, 350,000 and 250,000. At a final total of 990,000 the server assigns 330,000, 385,000 and 275,000. At 810,000 it assigns 270,000, 315,000 and 225,000.

[ShareCalculator.ItemizedWeights](../backend/src/WhoPayWho.Core/ShareCalculator.cs) keeps the intermediate values whole even when the remainder cannot divide evenly. For three sharers, each starts with weight 750,000. Each owner then adds three times the item's value. The common factor cancels when the total is distributed. With zero sharers Core uses a factor of one and [EventValidator](../backend/src/WhoPayWho.Core/EventValidator.cs) requires the items to consume the entire subtotal.

## What covering changes

[CoverageEditor](../frontend/src/features/events/components/CoverageEditor.tsx) lets a participant choose another group member, including someone outside the split. If Chi covers An in the service charge example, Chi takes 605,000 and An takes zero. The original payer contributions stay unchanged. A member covering another person cannot pass on their own share. This rule makes the order of the transfers irrelevant.

In C#, `int? CoveredBy` holds a membership ID or null. Core uses `GetValueOrDefault` on its dictionary so an outside member can start at zero. Go can use a pointer for the optional ID and read the zero value of a missing map entry. JavaScript can use `shares.get(id) ?? 0`. Python can use `shares.get(id, 0)`. All three still need to validate the membership ID and prevent chains before transferring a share.

## Verify

Run `pnpm exec vitest run src/features/events/components/SplitEditor.test.tsx` from frontend. In the editor try the example above, change the final total and check the preview. Then clear the sharers and set the subtotal to 150,000. The two personal items now cover the bill. Raising the subtotal by one đồng requires a sharer again. On a refund, verify the itemized option is disabled in both languages.
