# Who Pay Who

Group members share costs during an outing and settle up afterward.

## Development

Follow the [accepted architecture](docs/architecture.md). Work one milestone at a time and wait for the user's go-ahead before starting the next. Save each lesson in Markdown under `lessons/`, including the implementation, .NET concepts, comparisons with Go, JavaScript and Python, and verification steps.

## Language

**Event**:
One shared cost or refund, such as lunch or a returned ticket, including who paid and how it is divided.
_Avoid_: Expense

**Participant**:
A member included in an event's split. Their share is the amount calculated from the split rules, which another member may cover.
