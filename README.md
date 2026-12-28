# Who Pay Who

A .NET 10 console app for settling shared expenses after an outing. You record who paid for each event and who took part. The app works out each person's balance, suggests who pays whom, and explains how it got each person's amount.

The full design, including validation rules and algorithms, is in [docs/plan.md](docs/plan.md).

## Concepts

| Term | Meaning |
| --- | --- |
| Group | A trip or outing. Each group has its own members, events and settlement mode. |
| Member | A person in a group. Names are unique within a group, ignoring case. |
| Event | One expense. It has a title, a date, a total, one or more payers and one or more participants. |
| Split | How the total is divided among participants. See [Split methods](#split-methods). |
| Covering | One member pays another participant's share, for example a treat. The covered person's share becomes 0. |
| Refund | An event with a negative total, for example money returned to the group. |
| Balance | Total paid minus total share, across all events. Positive means the member is owed money. Balances always add up to 0. |
| Settlement | The payments that bring every balance to 0. |

### Split methods

| Method | What each participant's value means | Example input |
| --- | --- | --- |
| `itemized` | No value. You list what each person ordered for themselves, and the participants share the rest equally. The usual choice for a restaurant bill. | Items `An=10 mojito, Binh=15 beer`, shared by `An, Binh, Chi` |
| `equal` | No value. The total is split evenly. | `An, Binh, Chi` |
| `exact` | The amount they owe. Values add up to the total. Use it when the amounts are already known, for example separate receipts. | `An=10, Binh=15.50, Chi=24.50` |
| `percentage` | Their percentage. Values add up to 100. | `An=33.33, Binh=33.33, Chi=33.34` |
| `proportional` | Their subtotal before tax, service or discount. The final total is split in proportion. | `An=35, Binh=35, Chi=20` |

With `itemized`, each person's share is their own items plus an equal part of the shared rest, scaled to the final total. Tax, service and discounts therefore fall on each person in proportion to what they ordered, so nobody pays the service charge on someone else's drink.

Amounts have at most 2 decimal places. When a split doesn't divide evenly, the leftover cents go to the people with the largest rounding remainders, and ties go to whoever was added to the group first. A split always adds back up to the total exactly.

### Settlement modes

- **`simplified`** (default) uses as few payments as possible. The member who owes the most pays the member owed the most, and this repeats until everyone is at 0. You may end up paying someone who never paid for you. Your total is the same either way.
- **`direct`** only has you pay people who actually paid for you. It works out the debts event by event, adds them up per pair of people, and cancels out debts that go both ways. It can need more payments than simplified mode.

## Start the local stack

Run `docker compose up -d --build --wait` from this folder and open [WhoPayWho](http://localhost:8080). This applies pending migrations to the local development database. Use `docker compose down` to stop the stack and keep its data. See the [deployment guide](lessons/deployment.md) for isolated tests, hot reload, CI and the Vercel/AWS plan. Keep this development stack local.

### Neon PostgreSQL

The root Neon configuration links this checkout to the project's default branch.
Keep the CLI-generated `.env` and `.neon` local. Check the selected branch before starting.
The following command **applies pending EF migrations to the selected Neon database**
and starts the application using that database.

```powershell
docker compose -f compose.yaml -f compose.neon.yaml up -d --build --wait web
```

The API uses `DATABASE_URL` for pooled requests. The migration service uses
`DATABASE_URL_UNPOOLED` for a direct connection. Both require verified TLS and
channel binding. Local Compose without the override still uses the local database.
No data is copied between databases.

## Preview the Playful Social screens

From `frontend/`, run `pnpm install --frozen-lockfile` and `pnpm run review`, then open `frontend/dist/review.html` in a browser. This standalone file contains the sample screens and embedded fonts. No API or account is required. Use the screen selector to explore Playful Social with sample data.

For the live account flow, follow the [frontend guide](frontend/README.md). Choose **Continue as guest**, then **Create group**. Enter a group name, currency and optional member names. Open the member list to share a personal invitation link or QR code as creator. The dashboard lists your groups newest first. Use the account avatar to change language or upgrade your guest account. The sample screens still use fictional data. Keep guest cookies until you upgrade. See [guest sessions](lessons/02-1-guest-sessions.md), [Google setup](lessons/02-2-google-sign-in.md), [upgrades](lessons/02-3-guest-upgrades.md) and [personal claims](lessons/02-4-membership-claims.md). See the [React authentication lesson](lessons/01-4-react-authentication.md).

## Build

See the [architecture](docs/architecture.md), [sign-in lesson](lessons/01-authentication.md) and [monorepo lesson](lessons/01-1-monorepo.md). Run the examples from the repository root. See the [group authorisation lesson](lessons/02-authorization.md) for access rules.

Requires the .NET 10 SDK.

```
dotnet build backend/WhoPayWho.slnx
```

Build the whole solution after changing code. `dotnet test` doesn't rebuild the CLI project, so the CLI can keep running old code.

To save typing, give the built executable a short name.

PowerShell:

```powershell
Set-Alias wpw "$PWD\backend\src\WhoPayWho.Cli\bin\Debug\net10.0\WhoPayWho.Cli.exe"
```

bash:

```bash
alias wpw="$PWD/backend/src/WhoPayWho.Cli/bin/Debug/net10.0/WhoPayWho.Cli"
```

You can also run it without building first: `dotnet run --project backend/src/WhoPayWho.Cli -- <command>`.

## Data

Everything is saved to `data.json` in the **current directory**. Run the CLI from an empty folder to start fresh, and delete `data.json` to reset. The repo ignores `data.json`.

## Commands

| Command | What it does |
| --- | --- |
| `group create <name>` | Create a group. |
| `member add <group> <name>` | Add a member to a group. |
| `event add <group>` | Add an event. Asks for the details one by one. |
| `event list <group>` | List events with their IDs. |
| `event remove <group> <eventId>` | Remove an event. To edit an event, remove it and add it again. |
| `balances <group>` | Show each member's balance. |
| `settle <group>` | Show the suggested payments for the group's mode. |
| `explain <group> <member>` | Show the member's events with paid, share and net, then their payments, with a note when needed. |
| `mode <group> simplified\|direct` | Switch the settlement mode. |

Names are case-insensitive. A command that changes data prints `Saved.`. Errors go to stderr and the CLI exits with code 1.

### Answering the `event add` prompts

| Prompt | How to answer |
| --- | --- |
| Title | Any text. |
| Date | `yyyy-MM-dd`, or leave blank for today. |
| Total | The amount, for example `107.91`. Use a negative number for a refund. |
| Paid by | A single name if one person paid the whole total, otherwise `name=amount, ...`. |
| Split | `itemized`, `equal`, `exact`, `percentage` or `proportional`. Leave blank for equal. |
| Bill before charges | Only for `itemized`. The bill before tax, service or discount, or leave blank if it equals the total. |
| Personal items | Only for `itemized`. `name=amount label, ...`, for example `Binh=15 beer, Binh=5 fries`. The label is optional, and one person can have several items. Leave blank for none. |
| Participants | For `equal`, a list of names, or leave blank for everyone. For `itemized`, the people who share the rest, or leave blank for everyone. For other methods, `name=value, ...`. |
| Covered | `name=coverer, ...`, for example `Binh=An` if An pays Binh's share. Leave blank for none. |

The event is checked once all the prompts are answered. If anything is wrong, nothing is saved and every problem is listed.

## Manual test walkthrough

Run these from an empty folder. Each step shows what you should see.

### 1. Simplified vs direct settlement

Create a group with five members.

```
wpw group create Trip
wpw member add Trip An
wpw member add Trip Binh
wpw member add Trip Chi
wpw member add Trip Dung
wpw member add Trip Em
```

Add two events with `wpw event add Trip` and these answers.

| Prompt | Lunch | Taxi |
| --- | --- | --- |
| Title | `Lunch` | `Taxi` |
| Date | `2026-12-17` | `2026-12-17` |
| Total | `60` | `30` |
| Paid by | `An` | `Dung` |
| Split | blank | blank |
| Participants | `An, Binh, Chi` | `Chi, Dung, Em` |
| Covered | blank | blank |

```
> wpw event list Trip
  1  2026-12-17  Lunch  60.00  Equal  paid by An 60.00
  2  2026-12-17  Taxi  30.00  Equal  paid by Dung 30.00

> wpw balances Trip
An                  +40.00
Binh                -20.00
Chi                 -30.00
Dung                +20.00
Em                  -10.00

> wpw settle Trip
Chi pays An 30.00
Binh pays Dung 20.00
Em pays An 10.00
```

Binh only ate lunch, which An paid for, but simplified mode has Binh pay Dung. The explanation says so.

```
> wpw explain Trip Binh
Binh (Simplified)
Event                           Paid      Share        Net
1 Lunch                         0.00      20.00     -20.00
Balance                                             -20.00

Binh pays Dung 20.00
  You may be paying someone who didn't pay for you. This reduces the number of transfers. Your total stays the same.
```

An gets a note on the payment from Em, because An never paid for Em.

```
> wpw explain Trip An
An (Simplified)
Event                           Paid      Share        Net
1 Lunch                        60.00      20.00     +40.00
Balance                                             +40.00

Chi pays An 30.00
Em pays An 10.00
  You may receive money from someone you didn't pay for. This reduces the number of transfers. Your total stays the same.
```

Switch to direct mode. There are now four payments, and each one goes to someone who actually paid for the payer.

```
> wpw mode Trip direct
> wpw settle Trip
Binh pays An 20.00
Chi pays An 20.00
Chi pays Dung 10.00
Em pays Dung 10.00
```

`wpw explain Trip An` now shows Binh and Chi paying An, with no notes. Switch back with `wpw mode Trip simplified`.

### 2. Personal orders with a service charge

An pays a bill of 99.00. The bill before the service charge was 90.00. An had a 10 mojito, Binh a 15 beer and 5 fries, and the rest (60 of shared food) is split by everyone.

```
wpw group create Bar
wpw member add Bar An
wpw member add Bar Binh
wpw member add Bar Chi
wpw event add Bar
```

Answers: `Drinks`, blank, `99`, `An`, `itemized`, `90`, `An=10 mojito, Binh=15 beer, Binh=5 fries`, blank, blank.

```
> wpw balances Bar
An                  +66.00
Binh                -44.00
Chi                 -22.00

> wpw explain Bar Binh
Binh (Simplified)
Event                           Paid      Share        Net
1 Drinks                        0.00      44.00     -44.00
    beer 15.00
    fries 5.00
Balance                                             -44.00

Binh pays An 44.00
```

Binh's share is 20 of items plus 20 of shared food, plus 10% service on both. Chi pays 22, which is 20 of food plus service on that food only. An's share is 33, so An is owed 99 − 33 = 66.

### 3. Tax and service charge, with a treat

The bill is 107.91 including charges. The subtotals are An 35, Binh 35 and Chi 20, and An treats Binh.

```
wpw group create Dinner
wpw member add Dinner An
wpw member add Dinner Binh
wpw member add Dinner Chi
wpw event add Dinner
```

Answers: `Dinner`, blank, `107.91`, `An`, `proportional`, `An=35, Binh=35, Chi=20`, `Binh=An`.

```
> wpw explain Dinner An
An (Simplified)
Event                           Paid      Share        Net
1 Dinner                      107.91      83.93     +23.98
Balance                                             +23.98

Chi pays An 23.98
```

An's share is An's own 41.97 plus Binh's 41.96. `wpw explain Dinner Binh` shows a share of 0.00 and "No payments needed."

### 4. Two payers, a refund, exact and percentage splits

```
wpw group create Hotel
wpw member add Hotel An
wpw member add Hotel Binh
wpw member add Hotel Chi
```

Add four events with `wpw event add Hotel`.

| Prompt | Room | Tickets (refund) | Drinks | Snacks |
| --- | --- | --- | --- | --- |
| Title | `Room` | `Tickets` | `Drinks` | `Snacks` |
| Date | blank | blank | blank | blank |
| Total | `120` | `-30` | `50` | `10` |
| Paid by | `An=80, Binh=40` | `An` | `Chi` | `Binh` |
| Split | blank | blank | `exact` | `percentage` |
| Participants | blank | blank | `An=10, Binh=15.50, Chi=24.50` | `An=33.33, Binh=33.33, Chi=33.34` |
| Covered | blank | blank | blank | blank |

In the Tickets refund, An received 30 back on behalf of everyone, so An now owes each of the others their 10.

```
> wpw balances Hotel
An                   +6.67
Binh                 +1.17
Chi                  -7.84

> wpw settle Hotel
Chi pays An 6.67
Chi pays Binh 1.17
```

Check the arithmetic with `wpw explain Hotel Chi`. The net values per event add up to the balance.

```
Event                           Paid      Share        Net
1 Room                          0.00      40.00     -40.00
2 Tickets                       0.00     -10.00     +10.00
3 Drinks                       50.00      24.50     +25.50
4 Snacks                        0.00       3.34      -3.34
Balance                                              -7.84
```

Chi gets the extra cent on Snacks because Chi's percentage is the largest.

In direct mode, a note appears because Room had two payers.

```
> wpw mode Hotel direct
> wpw settle Hotel
An pays Binh 13.33
Binh pays Chi 12.16
Chi pays An 20.00
Note: when an event has several payers, who owes which payer follows a fixed order. Other splits between payers are equally fair.
```

Direct mode needs three payments here, which go around in a circle, while simplified mode needs two. That is the cost of only paying people who paid for you.

Remove the refund and check that the balances update.

```
> wpw event remove Hotel 2
> wpw balances Hotel
An                  +26.67
Binh                 -8.83
Chi                 -17.84
```

### 5. Errors

Each of these should print the message shown, exit with code 1 and save nothing.

| Try | Message |
| --- | --- |
| `wpw group create trip` | `A group named 'trip' already exists.` |
| `wpw member add Trip AN` | `A member named 'AN' already exists in 'Trip'.` |
| `event add` with payer `Zed` | `No member named 'Zed' in group 'Trip'.` |
| `event add`, total `30`, paid by `An=20` | `Payments do not add up to the total.` |
| `event add`, split `percentage`, `An=50, Binh=40` | `Percentages do not add up to 100.` |
| `event add`, covered `An=An` | `Participant An cannot cover themselves.` |
| `event add`, total `30.001` | `Total has more than 2 decimal places.` |
| `event add`, total `50`, `itemized`, items `An=40, Binh=20` | `Personal items add up to more than the bill before charges.` |
| `wpw mode Trip 5` | `'5' is not one of: simplified, direct.` |
| `wpw event remove Trip 99` | `No event 99 in 'Trip'.` |
| `wpw explain Trip Nobody` | `No member named 'Nobody' in group 'Trip'.` |
| `wpw hello` | The usage text. |

## Deploying UUIDs and email verification

1. Back up PostgreSQL and preserve the existing ASP.NET Data Protection keys. Stop writes and old API replicas. The migration rewrites tables, foreign keys and saved settlements under locks. It is one-way. Rollback requires restoring the backup with the previous release.
2. Configure the API using the environment variables below. Use a sender authorized by your provider and an SMTP server supporting STARTTLS. Keep credentials in the deployment secret store.
3. Run the new API image once with the existing `--migrate` command. Start the new API and frontend together. The local Compose stack already runs the migration service. Its trust-authenticated PostgreSQL configuration is for local development only.
4. Test registration, delivery and password recovery with a mailbox you control. SMTP sends run in a bounded in-memory queue. Monitor API logs for delivery failures. Request a fresh code if a restart interrupts delivery.

| API environment | Compose variable | Value |
| --- | --- | --- |
| `Smtp__Host` | `SMTP_HOST` | SMTP hostname |
| `Smtp__Port` | `SMTP_PORT` | 587 by default |
| `Smtp__From` | `SMTP_FROM` | Sender address |
| `Smtp__Username` | `SMTP_USERNAME` | SMTP login |
| `Smtp__Password` | `SMTP_PASSWORD` | SMTP credential |

All resource IDs are UUID strings. Old numeric URLs must be replaced. Registered users sign in again. Existing password users can add a recovery email from Account after signing in. Guests need the same cookie and Data Protection keys. Google sign-in remains separate.

All account POSTs require the session cookie and a fresh `X-CSRF-TOKEN` from `GET /api/auth/csrf`. Email codes expire after 15 minutes.

- Send `{email}` to `/api/auth/send-verification`, then send `{username,password,email,code}` to `/api/auth/register` or `/api/auth/upgrade`.
- Existing password accounts without email can submit `{email,code,password}` with their current password to `/api/auth/verify-email`.
- Send `{email}` to `/api/auth/forgot-password`, then submit `{email,code,password}` with the new password to `/api/auth/reset-password`. Success invalidates existing sessions and all previous reset codes.

## Database

The PostgreSQL API supports creating, listing and looking up groups, members and events. It does not share data with the CLI. To create a local database and look at the tables:

```
docker compose up -d db
cd backend
dotnet tool restore
dotnet ef database update --project src/WhoPayWho.Api
cd ..
docker compose exec db psql -U postgres -d whopaywho -c "\dt"
```

The first update logs a failed `__EFMigrationsHistory` query before applying the migration. That is expected, because the table doesn't exist yet. The database has no password and only accepts connections from this machine. `docker compose down -v` deletes it.

Run `dotnet run --project backend/src/WhoPayWho.Api --launch-profile http` and try
[the requests](backend/src/WhoPayWho.Api/WhoPayWho.Api.http) in order. Development
OpenAPI: http://localhost:5267/openapi/v1.json.

Sign in first and retain the session cookies. Fetch a fresh token from GET `/api/auth/csrf` after sign-in and send it as `X-CSRF-TOKEN` on POST, PUT, PATCH and DELETE. The creator automatically joins each new group.

POST a JSON name to `/groups` or `/groups/{groupId}/members`. Follow the
`Location` header to read the created resource, or GET the collection to list it.
Each new member creates a new person; matching names across groups do not link users.
Group names may repeat. Always identify a group by ID. Member names must be unique
within their group, ignoring case and preserving accents. Include optional `memberNames`
when creating a group or POST `{"names":["An","Binh"]}` to `/groups/{groupId}/members/batch`.
Duplicates return 409 with the conflicting indices and the entire request rolls back.
Members can rename themselves. Creators may also rename unclaimed spots.
Only the creator can permanently delete a group, including all history. Review the impact
in settings and type the exact group name. See the [group management plan](docs/milestone-3-implementation.md).

POST `/groups/{groupId}/events` with a title, ISO date, total, split name,
payments and participants (see the lunch request above in the HTTP file).
Use membership IDs from this group's members endpoint. For each participant,
`value` defaults to zero and `coveredBy` is optional. For `Itemized`, also send
`itemization` with `subtotal` and `items` (`memberId`, `amount`, optional `label`).
Send `participants: []` if items cover everything and nobody shares the rest.
Invalid inputs return 400. GET the collection to list events or GET the returned
`Location` for one event. DELETE that location removes the event (204).

Under `/groups/{groupId}`, GET `/balances`, `/settlements` (suggestions only)
or `/members/{id}/explanation`. For suggestions and explanations, append
`?mode=Direct` or `?mode=Simplified` to override the group mode for that read.

New groups use VND. The creator may PATCH the group name. Any member can manage shared
rates in Group settings. GET the group to read `exchangeRates`. PUT `/currencies/{code}`
under the group with `expected` and `replacement`, using null for the old value on creation
or the new value on removal. A stale rate returns HTTP 409.

For a foreign expense, include the selected `rate` object from the group with all amounts in
that currency. The rate specifies how many VND (`vndRate`) buy `quantity` foreign units.
The server rounds the total to whole VND and distributes residual dong by largest remainder.
Responses retain the source amounts in `conversion`. When editing, send the stored rate
and include `editingId` in previews. Changes to group rates only affect new expenses.
Group responses include the caller's `myMembershipId`. GET `/api/dashboard` separates credits and debts by currency.

POST the event body to `/events/preview` to check shares. PUT replaces an unchecked event.
The creator can PATCH `/events/{id}/accounting` with `{"isAccountedFor":true}` to exclude it.
Unchecking restores it to calculations even if someone already paid outside the app.

GET `/settlements` returns a preview. The creator sends its `mode` and `previewVersion`
to POST `/settlements/finalise`. Refresh on 409. GET `/settlements/latest` returns the frozen
result or 204. Only the latest result is retained. The web API no longer records payments.

See [migration and verification](lessons/02-5-api.md) before upgrading an existing database.
From `frontend/`, run `pnpm contracts` after API changes and `pnpm contracts:check` to verify generated types.

## Automated tests

With Docker running, replay the five-member lunch and taxi example entirely
through HTTP against temporary PostgreSQL, once per settlement mode:

```powershell
dotnet test backend\tests\WhoPayWho.Api.Tests --filter "FullyQualifiedName~OutingTests"
```

The test checks the initial balances and Binh's explanation, records all three
simplified or four direct payments, then verifies five zero balances and no
remaining suggestions in the selected mode. No local database setup is needed.

```
dotnet test backend/WhoPayWho.slnx
dotnet test backend/WhoPayWho.slnx --filter "FullyQualifiedName~ShareCalculatorTests"
```

The Core tests cover the calculations and validation. They check that balances add up to 0 and that applying the suggested payments clears every balance. The API tests check the database schema against a throwaway PostgreSQL container, so they need Docker running. The CLI has no automated tests, and this walkthrough covers it.

## Project layout

```
backend/WhoPayWho.slnx
  backend/src/WhoPayWho.Core/            models, validation and calculations, no file or console access
  backend/src/WhoPayWho.Cli/             commands, prompts and data.json storage
  backend/src/WhoPayWho.Api/             HTTP endpoints, database schema and migrations
    Features/Events/             event routes, service and request/response types
    Features/Settlements/        balances, previews, snapshots and explanations
    Features/Groups/             group and member routes, service and request/response types
    Data/Entities/               one class per database table
    Data/Migrations/             EF Core schema history
    Middleware/                  shared HTTP error handling
  backend/tests/WhoPayWho.Core.Tests/    xUnit tests for Core
  backend/tests/WhoPayWho.Api.Tests/     xUnit tests on PostgreSQL
docs/plan.md                     design and test cases
```
