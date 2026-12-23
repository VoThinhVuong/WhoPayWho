# 1.3 — Playful Social

Playful Social is the selected design. Run `pnpm dev` in `frontend/`. Open `/` for live accounts or `/preview/social` for the offline-friendly sample flow. The sample screen selector switches between login, groups, group details, event entry, suggested transfers and the balance breakdown.

## What changed after the design decision

We removed the theme selector, alternate routes, conditional typography and unused artwork. The component no longer takes a direction prop. A single [stylesheet](../frontend/src/features/preview/preview.css) defines the lavender background, dark outlines, cream cards and purple actions. Baloo 2 gives headings their shape. DM Sans keeps amounts and form labels readable. The [friends illustration](../frontend/src/features/preview/Artwork.tsx) scales as SVG.

## Keep behaviour separate from appearance

[LoginView](../frontend/src/features/preview/PreviewPage.tsx) renders both forms. The parent supplies the submit callback. The live version contacts the account service. The sample version uses read-only fields and navigates to the fictional group. Keeping separate callbacks allows this design to be tested without a server.

| Language | How to pass the action |
| --- | --- |
| C# | A delegate such as `Func<Credentials, Task>` |
| Go | A function parameter |
| JavaScript / TypeScript | A callback prop with a typed signature in TypeScript |
| Python | A callable argument |

## Check your understanding

Open the standalone preview with the network disconnected. Follow the three events and explain why the final balance is 500,000 VND. Which parent callback would need to change to use real data? Why must the server still verify membership?
