---
title: API keys
tags: [architecture]
---
Scripts sign in with a key instead of a password. A key belongs to a workspace, is shown once when made, and is stored hashed.

Each key has a prefix that is safe to log, so that a leaked one can be found and revoked without printing it. A key can be limited to reading.

Keys are rotated every ninety days, and at once if one may have been exposed. The steps are in [[Rotating API keys]]. Requests made with a key count against the same [[Rate limits]] as a person's. See [[Workspaces and users]].
