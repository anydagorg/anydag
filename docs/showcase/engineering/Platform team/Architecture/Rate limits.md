---
title: Rate limits
tags: [architecture]
---
Limits protect sign-in first and capacity second.

| Route | Limit | Counted by |
|---|---|---|
| Sign-in | 10 a minute | address and network |
| Password reset | 3 an hour | address |
| Upload | 60 an hour | workspace |
| Everything else | 600 a minute | token |

A refused request gets a 429 with the number of seconds to wait. Counters live in memory on each instance, so the real ceiling is a little higher than the table says, which we accept for now. See [[Sign-in flow]] and [[API keys]].
