---
title: Sign-in flow
tags: [architecture]
---
The browser posts the email and password to the API, which asks the auth module to check them. Auth reads the user row, compares the password hash and, if it matches, issues a session token that the API sets as a cookie. The sequence is drawn on [[Documents and sign-in]].

What the drawing leaves out:

- A wrong password and an unknown address get the same answer and take about the same time.
- Attempts are limited per address and per network ([[Rate limits]]).
- The cookie is `HttpOnly`, `Secure` and `SameSite=Lax`.

How a password is stored is [[ADR 3 Memory-hard password hashing]]; how long a token lives is in [[Sessions]].
