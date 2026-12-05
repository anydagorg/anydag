---
title: Workspaces and users
tags: [architecture]
---
A workspace is a tenant. Nothing is shared between two of them, and there is no query that reads across them outside the operations console.

A user belongs to exactly one workspace. The same email address in two workspaces is two rows, which keeps removal simple: deleting a workspace deletes its people.

The `slug` appears in links and cannot change once chosen.

Roles are deliberately plain for now, owner and member. Finer permissions will wait until somebody needs one we cannot express. See [[Data model]], [[Sign-in flow]] and [[API keys]].
