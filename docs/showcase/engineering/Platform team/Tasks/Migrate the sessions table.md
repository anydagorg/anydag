---
title: Migrate the sessions table
kind: task
number: 3
state: in-progress
priority: urgent
start: 2026-11-03
due: 2026-11-10
project: Autumn release
milestone: Sessions moved
---
Partition the sessions table by the month a token expires, without signing anybody out. The order of the steps and the way back are in [[Sessions table migration]].

- [x] Create the new table beside the old
- [x] Write to both, read from the old
- [ ] Read from the new table
- [ ] Drop the old table a week later

## Log
- 2026-11-03 10:15  Todo to In progress
- 2026-11-06 17:05  Writing to both tables. Reads still come from the old one.
- 2026-11-11 09:40  The copy took longer than planned: the batches had to shrink to keep sign-in quick.
