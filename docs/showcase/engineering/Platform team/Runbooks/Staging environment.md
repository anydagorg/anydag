---
title: Staging environment
tags: [runbook]
---
Staging is a smaller copy of production with its own database, object storage and keys. No customer data goes into it; a seed script builds three invented workspaces with documents of each type.

It is rebuilt from scratch on the first Monday of the month, which keeps the setup honest.

Outgoing mail is captured instead of sent.

Anyone can deploy a branch to it after saying so in the team channel. Used by [[Deploying]] and by rehearsals of [[Rolling back]]. See [[API keys]] for how its keys differ.
