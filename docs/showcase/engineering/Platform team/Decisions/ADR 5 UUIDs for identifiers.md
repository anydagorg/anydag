---
title: ADR 5 UUIDs for identifiers
tags: [decision]
---
**Status:** accepted.

**Context.** Sequential numbers in links tell an outsider how many documents exist and invite guessing the next one.

**Decision.** Every table uses a time-ordered UUID as its primary key.

**Consequences.** Identifiers can be made before a row is written, which helps retries. Time ordering keeps index inserts close together. They are long to read aloud, so support pages also show the workspace slug.

Authorisation never depends on an identifier being hard to guess. See [[Data model]] and [[Workspaces and users]].
