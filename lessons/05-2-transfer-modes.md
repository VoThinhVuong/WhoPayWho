# Read the transfer list without confusing it with a balance

A pays $10 for B. Then B pays $10 for C. The ledger gives A a credit of $10, B a net balance of zero and C a debt of $10.

| Mode | Suggested transfers |
| --- | --- |
| Direct | B pays A $10 and C pays B $10 |
| Simplified | C pays A $10 |

Both suggestions give B a net change of zero. This is why a zero-balance card should still allow navigation to Settle up.

## How Core produces the rows

[DirectSettler](../backend/src/WhoPayWho.Core/DirectSettler.cs) matches each event separately. A C# dictionary keyed by a pair of membership IDs accumulates amounts across events. Subtracting the reverse pair offsets opposite obligations. With several payers the chosen match follows a fixed order.

[GreedySettler](../backend/src/WhoPayWho.Core/GreedySettler.cs) starts with group balances. It repeatedly matches the largest debtor and creditor, breaking ties by membership ID. The algorithm can redirect a transfer. It does not guarantee the fewest possible transfers.

Both implement ISettler, so the service can select a strategy while returning the same transfer shape. Keep the UI in server order and resolve names by membership ID. Switching the current mode requests another preview and leaves the saved result alone.

## Compare implementations

Go can use a two-field struct as a map key. Python uses a tuple of integers. In JavaScript two separate arrays with identical contents are different Map keys. Nested maps keyed by numeric IDs avoid that issue if a client needs pair lookups. Here the frontend can simply render the transfer list computed by Core.

## Verify

Add a third event where C pays $10 for A. All three balances now equal zero. Direct still shows the three transfers and Simplified shows none. The creator can account for these three events in either mode. Once all events are checked, the empty current selection cannot be finalised again.
