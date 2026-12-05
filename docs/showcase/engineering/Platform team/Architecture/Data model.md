---
title: Data model
tags: [architecture]
---
Four tables carry the product. A `workspace` owns its users and its documents, and a document owns the candidates found in it. They are drawn on [[Documents and sign-in]].

| Table | Holds | Points at |
|---|---|---|
| `workspace` | the unit of isolation | |
| `app_user` | a person who can sign in | `workspace` |
| `document` | an uploaded file and its name | `workspace` |
| `candidate` | one proposed fact and its status | `document` |

Every query is scoped by `workspace_id`, and a candidate reaches its workspace through its document. Identifiers are covered in [[ADR 5 UUIDs for identifiers]]. See also [[Workspaces and users]] and [[Candidate review]].
