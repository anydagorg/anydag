---
title: Rolling back
tags: [runbook]
---
Roll back first, understand second.

- Redeploy the previous build; it is kept for fourteen days.
- Do not reverse a migration under pressure. Migrations are written so that the old code still works with the new schema.
- If data was written wrongly, stop the writer, then repair with a script that can be run twice.
- Write down what was seen and when, while it is fresh.

Practise on [[Staging environment]] once a quarter, so the first time is not during an incident. See [[Deploying]] and [[Sessions table migration]].
