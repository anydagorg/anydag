---
title: Passwords
tags: [architecture]
---
Passwords are checked for length, at least twelve characters, and against a list of known leaked ones. There are no composition rules and no forced rotation.

The stored value is a salted hash made by a memory-hard function, with its parameters kept beside it so they can be raised later. When a person signs in and their hash uses old parameters, it is rewritten then, which is the only moment the plain password is available.

Reset links are single use and expire in one hour. See [[ADR 3 Memory-hard password hashing]] and [[Sign-in flow]].
