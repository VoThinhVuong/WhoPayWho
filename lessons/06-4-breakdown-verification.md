# Verifying the journey from group to event

From frontend, run `pnpm test:browser membership.spec.ts -g "balance breakdown"` with Docker and a compatible browser available. The harness starts an isolated PostgreSQL database and serves the built client against ASP.NET Core.

Use distinct Playwright contexts for different accounts. Tabs in one context share the authentication cookie. ASP.NET Core resolves the viewer from that cookie, while the selected member comes from the route. An authenticated outsider must still fail the group membership check. Equivalent tests in Go use separate cookie jars, JavaScript uses browser contexts, and Python can use independent client sessions.

## Review beyond the arithmetic

1. At phone width, use the keyboard to follow a member link, choose another member, open an event and go Back. Verify focus, scroll position, long titles and signed amounts. Repeat on desktop in the other language.
2. Confirm that an absent member and a member with no relevant events have different explanations. Compare a zero balance with opposite Direct transfers.
3. Check a saved itemized event with all items assigned, then one with a shared remainder. Check a refund, coverage, multiple payers and rounding in both currencies against the server response.
4. Sign out and use Back. Confirm that the previous account's private rows are gone.
