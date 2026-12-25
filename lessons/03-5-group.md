# Group details and accounting

[GroupPage.tsx](../frontend/src/features/group/GroupPage.tsx) reads group metadata, members, active balances and the complete event list. Match myMembershipId to the balance row. A missing row is an error. A zero row means the caller is settled. Only an all-zero set supports the stronger “Everyone is settled” label.

For example, if An has 0, Bình has +100 and Chi has −100, An sees a personal zero while the group still has work to do. The browser displays balances calculated by Core. Currency formatting is independent of the UI language. The event date is a .NET DateOnly, so display its calendar date in UTC to avoid shifting it across local midnight. Sort a copy by descending ISO date and then descending ID. Preserve multiple payer names and signed refunds.

## Why the checkbox is controlled

The creator sends an explicit isAccountedFor boolean through PATCH. Ordinary members see the same status as text. Opening the confirmation dialog does not change the event. Cancelling restores focus. Confirming sends false and includes the event again. The server serialises changes with finalisation and enforces the creator check. The old settlement remains frozen.

ASP.NET Minimal APIs bind the JSON body to a typed request. The required boolean prevents a missing field from silently becoming false. In Go a pointer can distinguish omitted from false, JavaScript can check Object.hasOwn and a Python validation model can require a bool with no default. An explicit target is safe to repeat. A toggle could reverse an earlier successful request.

## Verify

Run `pnpm test src/features/group`. Run `pnpm test:browser` against the disposable stack. The browser test seeds two events through HTTP, checks one, cancels a reopening and then confirms it. Balances must change only after successful writes. Add event, Settle up and See breakdown provide translated coming-soon notices until their respective milestones.
