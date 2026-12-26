# 4.6 Preview, refunds and explicit saving

## One request for two operations

In EventEditorPage the validated request becomes part of the TanStack Query key. The preview hook waits 350 ms inside the query function. An input change removes the observer from the old key and aborts the timer or fetch. The same signal travels through the CSRF request and the POST. Separate keys also isolate a delayed response if a transport ignores cancellation. The preview has zero cache retention once unused.

Save requires success on the current key, an idle fetch and an online device. A synchronous ref closes the gap before React renders the pending button. The mutation sends the same body with POST for creation or PUT for replacement. It never retries automatically. A dropped connection after commit is indistinguishable from a failed write to the browser, so refresh the group and warn the person to inspect it before trying again.

## Trace a refund

For a refund of 100 with one recipient and an exact split of 40 and 60, the mapper sends a total and payment of −100 and values of −40 and −60. If the recipient owns the first share, their net change is −100 minus −40, or −60. The other member changes by +60. Percentage and proportional inputs remain nonnegative weights. The preview and the detail response both call the same .NET projection.

ShareCalculator uses decimal for amounts and BigInteger for products of weights and minor units. It ranks remainders and uses membership IDs to resolve ties. This keeps the total exact even for 100 divided by three. The Web API passes CancellationToken to asynchronous EF operations. Cancellation is cooperative and a client abort cannot undo a committed transaction.

## Compare implementations

A Go handler can pass request.Context() into QueryContext. JavaScript uses AbortSignal for fetch and explicitly clears a debounce timer. In Python asyncio a task receives CancelledError at an await point. All three require separate handling of cancelled reads and uncertain writes.

## Verify

Run `pnpm exec vitest run src/features/events/EventEditorPage.test.tsx src/features/events/eventMapper.test.ts` from frontend. The editor test leaves the first preview unresolved, changes the total and checks the first signal. It also simulates a disconnected save. In the browser, switch an itemized cost to Refund, check that the method changes to Equal and verify that the recipient label and signs change.
