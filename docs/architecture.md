# WhoPayWho architecture

Accepted 24 December 2026. This document distinguishes decisions from shipped features.

## Repository

One Git repository keeps API changes, client updates and tests reviewable together. Each ecosystem owns its tools and dependencies. The root holds Compose, project documentation and lessons.

- `backend/` contains the .NET solution, CLI, API, pure Core library, tests, SDK configuration and local tool manifest.
- `frontend/` contains the pnpm project. Keep component tests close to their features. Add root-level `e2e/` for Playwright when browser workflows span both applications.
- Group backend and frontend code by feature. In React, `app/` assembles routes and providers, `features/` owns domain screens and interactions, and `shared/` contains reusable UI, API plumbing and utilities. Shared code must remain independent of features.

## Product and technology

Build a mobile-first installable PWA. Prioritise quick event entry, clear balances, accessible controls, currency formatting and explanations for each event. Use React, TypeScript and Vite with Tailwind CSS and shadcn/ui. Introduce React Router, TanStack Query, React Hook Form, Zod, Lucide and Motion as needed. Use Vitest and Testing Library for frontend tests.

ASP.NET Core, EF Core and PostgreSQL own persistence and access control. Core remains authoritative for validation, rounding, shares, balances and transfers. Treat client previews as provisional. Generate TypeScript API contracts from OpenAPI with openapi-typescript. Keep unfinished form values separate from request DTOs.

Serve the UI and API under one origin. Vite and nginx proxy `/api` and `/groups` to ASP.NET Core during development. The React account screen uses `/api/auth` with cookies and anti-forgery tokens. Razor Pages remains available. Group routes enforce membership under `/groups`. The signed-in dashboard links to group pages under /g and account settings under /account. Personal invitations are managed inside each member list.

Use vite-plugin-pwa for installation, static assets, offline fallback and update prompts. Keep private API responses out of the shared asset cache. Later, isolate local drafts by account and clear private state on logout. Defer offline writes until retries, duplicate submissions, conflicts and permission changes are handled.

## Sequence

1. Authentication foundation and 1.1 repository restructuring are complete. Keep the application local.
2. Milestones 1.2 through 1.4 are complete. React and Vite power the frontend. Playful Social is the chosen design for all screens.
3. [Milestone 2](../lessons/02-authorization.md) is complete. Group routes enforce membership. Milestone 3 delivers the [dashboard and group screens](milestone-3-implementation.md). Milestones 4–6 cover event entry, settlements and balance explanations.
4. [Milestone 6.5](milestone-6-5-implementation.md) adds exact settlement optimization and payment explanations for groups of up to 20 members.
5. [Milestone 7](milestone-7-implementation.md) covers installation, offline recovery and app updates. Milestones 8 and 9 cover end-to-end verification and deployment.

Implemented in Milestones 2.1 through 2.4 — [Guest accounts, Google sign-in and membership claims](guest-accounts-and-claims.md).
See the [Milestone 2 implementation plan](milestone-2-implementation.md) for dependencies and release checks.

[Milestone 2.5 — API readiness](milestone-2-5-implementation.md) implements event selection, transfer previews and the latest settlement snapshot before the full group screens. See the [API lesson](../lessons/02-5-api.md) for migration and verification.
