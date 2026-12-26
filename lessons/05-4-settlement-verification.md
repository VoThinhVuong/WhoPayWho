# Verify settlements across sessions

## Choose the right test boundary

A Core test can show that the transfers balance. An API test can prove that a second user receives a forbidden response when attempting to finalise. A browser test is needed to connect the signed-in membership, visible actions, route selection and refreshed data.

The [browser harness](../frontend/scripts/browser-tests.mjs) builds the frontend and ASP.NET Core app, starts an isolated PostgreSQL container, applies migrations and proxies requests to the API. Separate Playwright browser contexts hold separate cookies. Two tabs in one context would share the same identity.

## Review checklist

1. Use a creator and a member, with an additional unclaimed spot. Compare the names and amounts in the two sessions. Only the viewer's own membership should carry the “You” label.
2. Switch the member's mode and check that the creator's selection stays put. Confirm that only the creator sees Finalise.
3. Check that a changed event invalidates a reviewed version. After a successful finalisation, open Settle up from the group. With no unchecked events it should open Latest saved.
4. Add an event and reopen Settle up. Current should open, with the previous result accessible on the other tab. Test returning from Manage events and keyboard navigation through the confirmation dialog.
5. Review English and Vietnamese at both phone and desktop widths. Check long names, signed refunds, currency formatting, focus order and whether a notification can cover the primary action.

Use the browser test report to distinguish automated assertions from manual checks still outstanding. Run the relevant test from frontend with `pnpm test:browser membership.spec.ts -g settlement`. Docker and a Playwright-compatible browser must be available.

## Compare implementations

ASP.NET Core's WebApplicationFactory can host endpoint tests without a browser. Go uses httptest with separate cookie jars. JavaScript can use Playwright contexts for browser identity, while Python can use separate HTTP client sessions or Playwright contexts. A real PostgreSQL transaction test is still important for checking locks and concurrent finalisation.
