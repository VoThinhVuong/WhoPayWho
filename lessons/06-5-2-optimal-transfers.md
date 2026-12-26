# Finding the minimum transfer count

For balances +8, +7, +5, −12 and −8, matching the largest outstanding amounts first takes four payments. Pair −8 with +8 and the remaining debtor can pay 7 and 5. Three payments also meet the lower bound because three people need to receive money.

## From balances to subsets

Ignore zero balances for this calculation. Assign a bit position to each remaining member in stable ID order. A bit position only has meaning inside this calculation. A database ID can be much larger than 20.

For every subset, try each member as the last in an ordering. Keep the greatest number of zero-sum prefixes among the smaller subsets and add one when the current sum is zero. Retain the winning predecessor. Walking backward recovers the order and its zero-sum boundaries.

Every balanced partition can be written as consecutive blocks. Conversely each pair of successive zero-sum boundaries encloses a balanced block. If k is the greatest number of blocks among n people, a settlement has at most k connected components because every component must balance. It takes at least n − k edges to connect those people. Settling each block by matching debtors to creditors reaches that bound. This argument permits payments between people who had no direct obligations.

## Runtime and verification

For 20 nonzero balances, the arrays hold 1,048,576 states. Iterating only set bits visits 10,485,760 possible predecessors. In .NET, arrays avoid allocating an object per state and decimal supports exact currency addition. Go can use slices and checked minor units. JavaScript bitwise operators have enough bits for these masks, though monetary sums need a safe integer range. Python integers are unbounded and lists have higher per-entry overhead.

Compare counts with an independent exhaustive search on small groups. Shuffle member order, replay the returned payments and verify the same per-member balances. Check zero, one-cent and whole đồng cases separately.
