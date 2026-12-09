---
title: ADR 3 Memory-hard password hashing
tags: [decision]
---
**Status:** accepted.

**Context.** If the user table leaks, the cost of guessing each password is what protects people.

**Decision.** Argon2id, chosen because it makes guessing on graphics cards expensive, with memory and iteration settings that take about a tenth of a second on our servers. Parameters are stored with each hash.

**Consequences.** Sign-in is deliberately slow, so [[Rate limits]] also protect our own processors. Raising the settings needs no reset: hashes are upgraded at the next sign-in, as [[Passwords]] describes.
