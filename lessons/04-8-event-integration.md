# 4.8 Verify the complete outing

## Exercise the boundaries

The browser suite in frontend/tests/membership.spec.ts creates a group and opens Bob's private invitation in a separate browser context. Separate cookie jars make the authorization check meaningful. Bob enters a cost, edits it, then the creator checks it. Bob can inspect and duplicate the checked event. Saving the copy as a refund and deleting it must leave the original visible.

The editor starts from a fresh membership read. React Hook Form applies defaults at mount, so subsequent refreshes can offer new members without changing the current selection. Changing route or mode mounts a new form. Both the login screen and account gate validate destinations with returnPath. GoogleSignIn independently checks the same route shapes in .NET before redirecting. A URL such as //host must fall back to the dashboard.

## Where guarantees come from

The .NET API reloads the event while holding the group's database lock. A checked or missing event cannot be replaced. For concurrent valid edits, the last successful replacement determines all dependent rows. EF Core's ExecuteDeleteAsync sends SQL immediately. The surrounding transaction is what makes those deletes and the later SaveChangesAsync atomic. Deleting current rows leaves saved settlement snapshots and the history markers intact.

In Go, group the commands on one sql.Tx. With JavaScript and PostgreSQL, keep one checked-out client for BEGIN, the lock, the edits and COMMIT. Python's database transaction context manager serves the same purpose. In each case test against PostgreSQL to exercise actual locking and constraints.

## Repeat the checks

1. Start Docker. In backend run `dotnet test` and `dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api`. Restore local tools first with `dotnet tool restore` if needed.
2. In frontend run `pnpm contracts:check`, `pnpm lint`, `pnpm test` and `pnpm build`. Contract drift means the generated client disagrees with the API. Inspect the DTO changes before regenerating.
3. Run `pnpm test:browser` with a Playwright browser installed. Set PLAYWRIGHT_CHANNEL to chrome to use an installed Chrome. The script builds both applications, starts an isolated PostgreSQL container and tears it down on exit.
4. Inspect dist/event-360-en.png, dist/event-360-vi.png and the corresponding 1280 images after the browser run. Check for clipping, sticky actions, readable Vietnamese labels, and a 34/33/33 split. Try an invalid amount, Cancel, and refresh. No unfinished event should appear.
