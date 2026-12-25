# Verifying the integrated group experience

## Reproduce the checks

1. Run `dotnet build backend/WhoPayWho.slnx` and `dotnet test backend/WhoPayWho.slnx` with Docker running. From backend run `dotnet tool restore` and `dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api`.
2. From frontend run `pnpm install --frozen-lockfile`, `pnpm contracts:check`, `pnpm build`, `pnpm lint` and `pnpm test`. If the contract check reports drift, inspect the API changes before regenerating with `pnpm contracts`.
3. Install Playwright Chromium or select an installed browser with PLAYWRIGHT_CHANNEL. For example in PowerShell use `$env:PLAYWRIGHT_CHANNEL='chrome'`. Run `pnpm test:browser --workers=1`.
4. Inspect the generated screenshots under frontend/dist. Check contrasting balance labels, guest prompts, member initials, focus outlines, checkboxes, currency amounts and Vietnamese accents. Test keyboard Escape and focus restoration on dialogs.

## Isolation and repeatability

[browser-tests.mjs](../frontend/scripts/browser-tests.mjs) builds both applications and the standalone sample. It starts PostgreSQL on an ephemeral loopback port with a generated password, migrates a fresh database and starts ASP.NET on a separate port. Vite preview proxies both backend route families. The runner sets WPW_TEST_ORIGIN for its child process and stops its own services afterward. The browser tests create and permanently delete test records. Only use a disposable origin when running them manually.

The migration process opens a .NET dependency injection scope for AppDbContext and exits before the web host starts. EF records applied migrations in __EFMigrationsHistory. The initial probe for that table may log a missing-table message on an empty database. Verify the process exit status and subsequent migration logs.

A .NET await using scope releases resources on failure. Go uses defer, JavaScript uses finally and Python uses a context manager. Here Playwright isolates browser cookies between the creator and claimant. That exercises real session checks, versioned invitations, anti-forgery tokens and access restrictions across accounts.

## Coverage boundaries

The live journeys exercise guest upgrade, personal invitations and replay rejection, self-renaming, member addition, mixed currencies, a USD refund, refreshed balances, event accounting, language selection and typed deletion. The separate review suite loads sample data offline at 320, 390 and 1280 pixels. A real provider sign-in, physical phone QR scan and deployment require separate verification.
