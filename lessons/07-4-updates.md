# Applying an update safely

Consider two tabs. One displays the dashboard and one has a half-entered dinner. An update action in the dashboard can affect both tabs because they share a service-worker registration. Updating safely requires checking whether the other page can reload.

Separate the moment a new build becomes available from the moment a person accepts it. Defer activation when a tab is busy or cannot confirm readiness. Coordinate using readiness signals only. Never send form values, tokens or member names between tabs to decide whether to reload.

## Verify

Serve build A, open two pages, then publish build B on the same origin. Choose Later and keep typing. Confirm that an update cannot interrupt a save. Once both pages are ready, apply the update and count reloads. Reload offline to check which shell is active.

A frontend bundle can remain open across a backend release. ASP.NET Core response contracts should therefore tolerate existing clients during a transition. Go JSON structs, JavaScript clients and Python response models also benefit from additive changes and explicit version checks when semantics change.
