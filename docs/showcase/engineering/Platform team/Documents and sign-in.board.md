---
title: Documents and sign-in
tags: [architecture]
---

```erd {#model x=0 y=0 title="Data model"}
entity workspace { id uuid pk; slug text }
entity app_user  { id uuid pk; workspace_id fk; email text }
entity document  { id uuid pk; workspace_id fk; name text }
entity candidate { id uuid pk; document_id fk; status text }

workspace ||--o{ app_user
workspace ||--o{ document
document  ||--o{ candidate
```

```sequence {#signin x=760 y=0 title="Sign-in"}
participant browser "Browser"
participant api "API"
participant auth "Auth"
participant db "Database" kind=db

browser ->> api : "POST /login"
api ->> auth : "verify the password"
auth ->> db : "read the user"
auth -->> api : "a session token"
api -->> browser : "set the cookie"
```
