---
title: ADR 1 One relational database
tags: [decision]
---
**Status:** accepted.

**Context.** The data is small, related and needs transactions. The team is small.

**Decision.** One relational database holds everything except the uploaded files themselves, which go to object storage. Search starts with the database's own text index.

**Consequences.** One thing to back up and to run locally. Joins across the product are cheap. If search outgrows the index we will add a search service and accept keeping it in step.

Related: [[Data model]], [[ADR 4 Parse documents in a worker]], [[Staging environment]].
