# Verifying the installed app

Use a production build for worker tests. The development server and the standalone design review have different build behavior. A successful development page load says little about which resources the worker will serve after a reload.

## Checks

1. Open a clean browser context, navigate online and wait for service-worker control. Prepare a private fixture through the isolated API.
2. Disconnect while editing. Confirm that the inputs remain, no write is queued and reconnecting refreshes access. Reload offline separately to verify the public shell.
3. Inspect Cache Storage. Check authentication callbacks, private URLs and response contents. Exercise the production nginx routes separately from Vite preview.
4. Switch between two builds at the same origin and exercise deferred activation. Record physical device checks separately from desktop emulation.

An ASP.NET Core test host can verify the API response and cookies. Worker interception happens in the browser, outside the host. Go's httptest, JavaScript request mocks and Python's test clients have a similar boundary. Use a real browser context to exercise service-worker control and independent storage.

## Reproduction

Run these from `frontend/`. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome when the bundled browser is unavailable.

- `pnpm test:browser pwa-recovery.spec.ts --workers=1 --retries=0` builds the real API and frontend and uses disposable PostgreSQL in Docker.
- `pnpm test:browser --pwa-update --reporter=line` serves two versions on one origin with a controlled test API. It simulates a failed worker download, deferral, an edited form and a delayed write in another tab.

The real API recovery scenario passed in Chrome. The production worker listed 63 precache entries totaling 1,096.89 KiB. The test checks the formatted VND fields after reconnecting, confirms a single explicit save and checks the offline shell in both languages at 360 and 1280 pixels.

The two-build Chrome run passed. Both tabs retained their routes through one reload each and the updated shell launched offline. The separate nginx smoke check used a stub upstream in an isolated Docker network. It verified manifest and worker MIME types, revalidation, immutable hashed assets, missing asset 404s, API 403s, a health 503 and a callback redirect with its Location intact. Physical Android and iOS installation still needs device testing.
