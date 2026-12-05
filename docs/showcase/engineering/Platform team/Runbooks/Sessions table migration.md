---
title: Sessions table migration
tags: [runbook]
---
The sessions table holds every token ever issued, and pruning it with deletes causes long pauses. The plan is to partition it by the month a token expires, so old months can be dropped whole.

1. Create the new table beside the old.
2. Write to both; read from the old.
3. Copy rows that have not expired, in small batches.
4. Compare counts, then read from the new.
5. A week later, drop the old one.

Nobody should be signed out. The way back at steps 1 to 4 is to stop writing the new table. See [[Sessions]], [[ADR 2 Server-side sessions]] and [[Rolling back]].
