---
title: ADR 2 Server-side sessions
tags: [decision]
---
**Status:** accepted.

**Context.** Signed tokens that carry their own claims avoid a lookup, but cannot be withdrawn before they expire.

**Decision.** Sessions are random tokens looked up on each request. Only their hash is stored.

**Consequences.** Signing out and removing a person take effect at once. Every request costs one indexed read, which is negligible at our size. The table grows and has to be pruned, which led to [[Sessions table migration]].

See [[Sessions]] and [[ADR 1 One relational database]].
