---
title: Rotating API keys
tags: [runbook]
---
For our own service keys, every ninety days:

1. Make the new key beside the old one; both work.
2. Update the secret store and restart the worker, then the API.
3. Confirm in the logs that requests carry the new prefix.
4. Revoke the old key.
5. Record the date.

If a key may have leaked, skip the overlap: revoke it first and accept a short outage. Then read the access log for its prefix.

Customers rotate their own keys the same way from the settings page. See [[API keys]], [[Deploying]] and [[Staging environment]].
