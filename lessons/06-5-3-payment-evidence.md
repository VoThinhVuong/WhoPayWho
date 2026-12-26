# Explaining a reassignment

Suppose An owes Chi 6 and Duy 4. Bình owes Chi 4 and Duy 6. One minimum settlement sends 10 from An to Chi and 10 from Bình to Duy. To explain An's payment, keep 6 on its original pair and follow the remaining 4.

| Original obligation | Amount | Suggested payment using that portion |
| --- | ---: | --- |
| An owes Duy | 4 | An pays Chi |
| Bình owes Chi | 4 | Bình pays Duy |

Both suggested payments refer to the same exchange. Counting the exchange twice would overstate the original obligations.

## Why cycles work

Combine original obligations with reversed suggested payments. Incoming and outgoing amounts balance at each vertex. The residual cycle above goes An → Duy → Bình → Chi → An. The two reversed legs identify the suggested payments. Subtracting the smallest amount on the cycle preserves balance and exhausts at least one leg. Repeat until nothing remains.

A cycle of original obligations alone cancels. One reversed leg can replace a chain. Several reversed legs describe an exchange. A cycle is one valid explanation of the result. It cannot establish who actually paid for another person outside the recorded events.

In C#, keep source identifiers separate from mutable remaining amounts so the final evidence can be replayed. Go can use edge indices into a slice. JavaScript can use a Map keyed by edge ID. Python can use a dataclass and adjacency lists. A dictionary keyed only by sender and recipient loses parallel events.

## Verify

Sum the portions for each suggested payment and check the original amount. Independently check each source obligation including portions cancelled before matching. Repeat with a circular debt, two events between the same pair and a refund.
