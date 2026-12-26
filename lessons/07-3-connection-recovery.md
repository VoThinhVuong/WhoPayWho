# Preserving a form through connection loss

An unsaved itemized dinner belongs to the open editor. Keep the editor mounted while connectivity changes. Its inputs can survive a temporary disconnect, but closing the tab or reloading loses the unsaved values. Never copy them into the shared app cache.

Treat browser connectivity as a hint. A reachable network can still have an unreachable application server. Revalidate the session and group access before enabling private work again. If another person signed in, discard the old form. If another member changed the event, ask the editor to review the current data.

## Why writes need special treatment

The API can commit a transaction just before the connection drops. A missing response leaves the caller unsure whether a save succeeded. Retrying a create request could produce a second dinner. Inspect the current group before submitting again.

ASP.NET Core exposes RequestAborted to signal a disconnected caller. This cannot roll back an already committed transaction. Go's request context, JavaScript's AbortSignal and Python task cancellation have the same boundary.

## Verify

Fill a form, disconnect, reconnect and compare the original inputs. Count POST requests before pressing Save. Test a lost response separately from a request rejected before dispatch. Open another tab, change accounts and ensure the first account's figures do not appear for the second.
