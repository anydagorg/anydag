---
title: Sessions
tags: [architecture]
---
A session is a random token of 256 bits. The server stores only its hash, so a copy of the table cannot be replayed.

It lasts thirty days from the last use and at most ninety from sign-in. Changing a password ends every other session of that person.

We keep sessions in the database rather than in signed cookies, so that signing someone out takes effect on the next request ([[ADR 2 Server-side sessions]]).

The table is due to be split by expiry month, planned in [[Sessions table migration]]. See also [[Sign-in flow]].
