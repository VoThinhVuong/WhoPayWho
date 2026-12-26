# Who Pay Who

Group members share costs during an outing and settle up afterward.

## Development

Prefer concise command output. Filter or summarize results first and request more detail only when needed to verify something. Combine related commands in one call when practical.

Use pnpm for all frontend work. Keep frontend/pnpm-lock.yaml as the single frontend lockfile. See the [deployment guide](lessons/deployment.md) for local Compose, Vercel and AWS. Keep progress labels and lesson references out of Git commit messages.

Use Conventional Commits with the repository's existing scopes. Split work into focused, independently reviewable commits in dependency order. Keep related tests with each change and separate unrelated documentation or configuration changes.

Follow the [accepted architecture](docs/architecture.md). Work one milestone at a time and wait for the user's go-ahead before starting the next. Save each lesson in Markdown under `lessons/`, including the implementation, .NET concepts, comparisons with Go, JavaScript and Python, and verification steps.

## Language

**Event**:
One shared cost or refund, such as lunch or a returned ticket, including who paid and how it is divided.
_Avoid_: Expense

**Participant**:
A member included in an event's split. Their share is the amount calculated from the split rules, which another member may cover.
