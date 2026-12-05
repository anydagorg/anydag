---
title: ADR 4 Parse documents in a worker
tags: [decision]
---
**Status:** accepted.

**Context.** Reading a long document takes from seconds to minutes, longer than a request should wait, and a crash in a parser should not take the API with it.

**Decision.** Uploads are recorded at once and parsed by a separate worker process that claims rows from a jobs table.

**Consequences.** The page has to show a document that is not ready yet. Jobs must be safe to run twice. Whether scheduled work such as exports should use the same table or a timer is still open.

See [[Document parsing]], [[ADR 1 One relational database]] and [[Invoice export]].
