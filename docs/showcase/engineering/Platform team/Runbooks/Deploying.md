---
title: Deploying
tags: [runbook]
---
We deploy on Wednesdays unless a fix cannot wait.

1. Check that the main branch is green and read the list of changes.
2. Run database migrations against [[Staging environment]] first.
3. Deploy to staging, sign in, upload a document, accept a candidate.
4. Deploy to production, one instance at a time.
5. Watch errors and sign-in success for thirty minutes.

A migration must work with both the old and the new code, because for a few minutes both are running. If something is wrong, follow [[Rolling back]]. The people involved agree the time at planning ([[How we work]]).
